"""Reproducible field scoring. No dataset text in the public output. SPDX-License-Identifier: MIT"""
import argparse
from decimal import Decimal, InvalidOperation
import hashlib
import json
import math
import os
from pathlib import Path
import random
import re
import sys
from tempfile import TemporaryDirectory

from field_benchmark import GENERATE, MODEL, LESSONS, RECIPE, SEEDS, EXTERNAL_LIMIT, call, chat, lines, save, sha
from field_benchmark import read_packs, lesson_hash, DIALOGUE, LIBRARY, TRANSFER, recipe
from field_predict import cases, read_adapter

ENGINES=('spyrm','pythia')
TASKS=('brief','writing','external','math','dialogue')
REV='04020392c7a817b6311912d6ad229c1c6ff83e9e'
DIGITS=r'-?(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)'
FINAL=re.compile(r'(?:^|\n)\s*####\s*('+DIGITS+r'(?:\.0+)?)\s*\Z')
NUM=re.compile(DIGITS+r'(?:\.[0-9]+)?')


def numeric(text,strict):
    if strict:
        match=FINAL.search(text)
        if text.count('####')!=1 or not match:
            return None
        number=match[1]
    else:
        values=NUM.findall(text)
        if not values:
            return None
        number=values[-1]
    try:
        return Decimal(number.replace(',',''))
    except InvalidOperation:
        return None


def count_ok(value,relation,n):
    if relation=='at least':
        return value>=n
    if relation=='less than':
        return value<n
    raise ValueError('Unexpected count relation.')


def unique(items):
    if len(items)!=len(set(k for k,_ in items)):
        raise ValueError('Duplicate key.')
    return dict(items)


def invalid(_):
    raise ValueError('Invalid JSON number.')


def parse_json(text):
    try:
        return json.loads(text,object_pairs_hook=unique,parse_constant=invalid)
    except (ValueError,RecursionError):
        return None


def constraint(key,params,text):
    # Transparent local subset. This is deliberately not the official IFEval evaluator.
    s=text.strip()
    if not s:
        return False
    name=key.split(':')[-1]
    fold=s.casefold()
    def count(word):
        return len(re.findall(r'(?<!\w)'+re.escape(word.casefold())+r'(?!\w)',fold))
    if name=='existence':
        return all(count(word) for word in params['keywords'])
    if name=='frequency':
        return count_ok(count(params['keyword']),params['relation'],params['frequency'])
    if name=='letter_frequency':
        return count_ok(fold.count(params['letter'].casefold()),params['let_relation'],params['let_frequency'])
    if name=='forbidden_words':
        return not any(count(word) for word in params['forbidden_words'])
    if name=='number_words':
        return count_ok(len(re.findall(r'\b\w+\b',s)),params['relation'],params['num_words'])
    if name=='number_bullet_lists':
        return len(re.findall(r'^[ \t]*[-*][ \t]+\S',s,re.M))==params['num_bullets']
    if name=='number_placeholders':
        return len(re.findall(r'\[[^\[\]\n]*[^\s\[\]][^\[\]\n]*\]',s))>=params['num_placeholders']
    if name=='number_highlighted_sections':
        return len(re.findall(r'(?<!\*)(\*{1,2})[^\s*](?:[^\n*]*[^\s*])?\1(?!\*)',s))>=params['num_highlights']
    if name=='json_format':
        return isinstance(parse_json(s),(dict,list))
    if name=='postscript':
        if params['postscript_marker']!='P.P.S':
            raise ValueError('Unknown postscript.')
        return bool(re.search(r'(?im)^\s*P\.\s*P\.\s*S\b',s))
    if name=='quotation':
        return len(s)>2 and s[0]==s[-1]=='"'
    if name=='no_comma':
        return ',' not in s
    if name=='english_capital':
        return s.isupper() and bool(re.search('[A-Z]',s))
    if name=='english_lowercase':
        return s.islower() and bool(re.search('[a-z]',s))
    if name=='title':
        return bool(re.search(r'<<[^<>\n]+>>',s))
    raise ValueError('Unscored constraint '+key)


def grade(task,row,raw):
    s=raw.strip()
    if task=='brief':
        expected=row['answer'].strip()
        exact=s==expected
        equivalent=exact
        if expected.startswith('{'):
            obj=parse_json(s)
            ref=parse_json(expected)
            equivalent=isinstance(obj,dict) and list(obj)==list(ref) and all(
                type(obj[k]) is type(ref[k]) and obj[k]==ref[k] for k in ref)
        return dict(exact=exact,format=equivalent)
    if task=='math':
        expected=numeric(row['answer'],True)
        if expected is None:
            raise ValueError('Unexpected GSM reference.')
        return dict(exact=numeric(s,True)==expected,number=numeric(s,False)==expected,
                    marked=numeric(s,True) is not None)
    if task in ('writing','dialogue'):
        words=re.findall(r'[^\W_]+',s.lower())
        count=max(0,len(words)-3)
        rep=1-len({tuple(words[i:i+4]) for i in range(count)})/count if count else 0.
        return dict(words=len(words),repeat=round(rep,7),
                    prose=len(words)>=12 and rep<=.15 and not re.search('<\\|(?:im_|end)|\uFFFD',s))
    if task=='external':
        passes=[constraint(k,p,s) for k,p in zip(row['instruction_id_list'],row['kwargs'],strict=True)]
        if len(passes)<2:
            raise ValueError('Expected a multi-constraint prompt.')
        return dict(exact=all(passes),checks=sum(passes),total=len(passes))
    raise ValueError('Unknown task.')


def convert(path,dest,base):
    """Read-only PEFT transpose into temporary MLX factor layout. For likelihood only."""
    from safetensors.numpy import load_file, save_file
    cfg=json.loads((path/'adapter_config.json').read_text())
    mods=['q_proj','k_proj','v_proj','o_proj']
    if (cfg['r']!=8 or cfg['lora_alpha']!=16 or set(cfg['target_modules'])!=set(mods)
            or cfg['use_rslora'] or cfg['use_dora'] or cfg['fan_in_fan_out'] or cfg['bias']!='none'):
        raise ValueError('Unexpected PEFT adapter.')
    src=load_file(path/'adapter_model.safetensors')
    factors={}
    for layer in range(24):
        for mod in mods:
            prefix=f'model.layers.{layer}.self_attn.{mod}.lora_'
            outdim=128 if mod in ('k_proj','v_proj') else 896
            for side,shape in [('A',(8,896)),('B',(outdim,8))]:
                t=src.pop('base_model.model.'+prefix+side+'.weight')
                if t.shape!=shape:
                    raise ValueError('Unexpected factor dimensions.')
                factors[prefix+side.lower()]=t.T.copy()
    if src or sum(x.size for x in factors.values())!=1081344:
        raise ValueError('Unexpected factor count.')
    weights=dest/'adapters.safetensors'
    config=dest/'adapter_config.json'
    save_file(factors,weights)
    save(config,dict(fine_tune_type='lora',num_layers=24,
         lora_parameters=dict(rank=8,scale=2.,dropout=0.,keys=['self_attn.'+m for m in mods])))
    hashes={k:sha(base/k) for k in ('config.json','tokenizer.json','tokenizer_config.json','model.safetensors')}
    save(dest/'generative.json',dict(format='spyrm-generative-1',base=hashes,bos=False,
                                    weights=sha(weights),config=sha(config)))


def assess(args,task,rows,engine,seed,answers):
    folder=args.work/task
    path,h=read_adapter(folder,task,engine,seed,args.extended)
    name='likelihood-'+(f'{engine}-{seed}' if path else 'base')
    cache=folder/(name+'.json')
    meta=dict(checkpoint=h,lessons=lesson_hash(task,args.extended),runner=sha(GENERATE),converter=sha(Path(__file__)))
    if cache.is_file():
        prior=json.loads(cache.read_text())
        if prior['meta']==meta and len(prior['rows'])==len(rows):
            return prior
    print('Scoring',name,flush=True)
    with TemporaryDirectory(dir=folder) as tmp:
        dest=Path(tmp)
        if path and engine=='pythia':
            convert(path,dest,args.base)
            path=dest
        opts=['--adapter',path] if path else []
        examples=dest/'references.jsonl'
        lines(examples,[dict(prompt=chat(task,r['question']),completion=r['answer']) for r in rows])
        def evaluate(cmd,extra):
            out=call([sys.executable,'-B',GENERATE,cmd,'--device','cpu','--base',args.base,
                      *opts,*extra],folder/(name+'.log'))
            value=json.loads(out.strip().splitlines()[-1])
            if value['kind']!='done':
                raise ValueError('Incomplete scoring run.')
            return value
        # Check the first 24 generated tokens on three prompts against the native CLI.
        parity=None
        if seed and engine=='pythia':
            prompts=dest/'parity.jsonl'
            lines(prompts,[dict(prompt=chat(task,r['question'])) for r in rows[:3]])
            audit=evaluate('predict',['--prompts',prompts,'--max-tokens',24])
            parity=[a.startswith(v) and bool(v) for a,v in zip(answers[:3],audit['predictions'],strict=True)]
            if not all(parity):
                raise ValueError('Verify the PEFT conversion before reporting losses.')
        result=evaluate('assess',['--examples',examples])
        if len(result['rows'])!=len(rows):
            raise ValueError('Incomplete likelihood evaluation.')
        record=dict(meta=meta,rows=result['rows'],parity=parity)
        save(cache,record)
        return record


def summarize(task,metrics,ids):
    n=len(metrics)
    if task in ('writing','dialogue'):
        tokens=sum(r['tokens'] for r in metrics)
        return dict(count=n,loss=round(sum(r['nll'] for r in metrics)/tokens,7),tokens=tokens,
                    prose=sum(r['prose'] for r in metrics),words=sum(r['words'] for r in metrics),
                    repeat=round(sum(r['repeat'] for r in metrics)/n,7))
    scores=dict(count=n,exact=sum(r['exact'] for r in metrics))
    if task=='brief':
        scores['format']=sum(r['format'] for r in metrics)
        paired={}
        for k,r in zip(ids,metrics,strict=True):
            paired.setdefault(k.rsplit('-',1)[0],[]).append(r['exact'])
        if any(len(v)!=2 for v in paired.values()):
            raise ValueError('Missing second museum instruction.')
        scores.update(pairs=sum(all(v) for v in paired.values()),works=len(paired))
    elif task=='math':
        scores.update(number=sum(r['number'] for r in metrics),marked=sum(r['marked'] for r in metrics))
    else:
        scores.update(checks=sum(r['checks'] for r in metrics),constraints=sum(r['total'] for r in metrics))
    return scores


def run(args,data,task,engine,seed):
    source='writing' if task=='external' else task
    folder=args.work/source
    _,digest=read_adapter(folder,source,engine,seed,args.extended)
    rows=cases(data,task)
    ids=[r['key'] for r in rows]
    path=folder/f'{task}-{engine}-{seed}-answers.json'
    out=json.loads(path.read_text(encoding='utf8'))
    limit=EXTERNAL_LIMIT if task=='external' else recipe(args.extended)[task]['limit']
    meta=dict(task=task,engine=engine,seed=seed,source=source,checkpoint=digest,lessons=lesson_hash(task,args.extended),limit=limit)
    if (out['meta']!=meta or out['keys']!=ids or len(out['answers'])!=len(rows) or len(set(ids))!=len(ids)
            or any(not isinstance(s,str) for s in out['answers'])):
        raise ValueError('Incomplete or mismatched answers for '+str(path))
    result=[]
    for i,s in enumerate(out['answers']):
        r=data['external'][i] if task=='external' else rows[i]
        stats=grade(task,r,s)
        result.append(dict(id=ids[i],hash=hashlib.sha256(s.strip().encode('utf8')).hexdigest(),**stats))
    parity=None
    if task in ('writing','dialogue'):
        record=assess(args,task,rows,engine,seed,out['answers'])
        parity=record['parity']
        for metric,score in zip(result,record['rows'],strict=True):
            metric.update(tokens=score['tokens'],nll=score['nll'])
    summary=summarize(task,result,ids)
    if task=='dialogue':
        summary['languages']={lang:summarize(task,[item for item in result if item['id'].split('-')[1]==lang],[])
                              for lang in ('en','es','fr','de')}
    print(task,engine,seed,summary,flush=True)
    return dict(task=task,engine=engine,seed=seed,checkpoint=digest,limit=limit,
                summary=summary,parity=parity,cases=result)


def difference(runs,task,metric,replicates=5000):
    # Paired cluster bootstrap. Average across seeds first. Both prompt
    # variants of an artwork always have the same resampling index.
    grouped={}
    for r in runs:
        if r['task']!=task or r['seed']==0:
            continue
        sign=1 if r['engine']=='spyrm' else -1
        for item in r['cases']:
            key=item['id'].rsplit('-',1)[0] if task=='brief' else item['id']
            row=grouped.setdefault(key,[0.,0])
            row[0]+=sign*item[metric]
            if sign==1:
                row[1]+=item.get('tokens',1)
    rng=random.Random(23)
    pairs=list(grouped.values())
    def value(sample):
        return sum(x[0] for x in sample)/sum(x[1] for x in sample)
    samples=sorted(value(rng.choices(pairs,k=len(pairs))) for _ in range(replicates))
    return dict(task=task,metric=metric,n=len(pairs),delta=round(value(pairs),7),
                low=round(samples[math.floor(.025*replicates)],7),high=round(samples[math.floor(.975*replicates)],7))


def main():
    root=Path(__file__).resolve().parents[1]
    p=argparse.ArgumentParser()
    p.add_argument('--base',type=Path,default=root/'runtime/qwen2.5')
    p.add_argument('--lessons',type=Path,default=root/'runtime/lessons.json')
    p.add_argument('--extended',action='store_true')
    p.add_argument('--work',type=Path,required=True)
    p.add_argument('--out',type=Path,required=True)
    args=p.parse_args()
    os.umask(0o077)
    if sha(args.base/'model.safetensors')!=MODEL or sha(args.lessons)!=LESSONS:
        raise ValueError('Use pinned inputs.')
    data=read_packs(args.lessons,TASKS,args.extended)
    runs=[run(args,data,t,e,s) for t in TASKS for s in (0,*SEEDS) for e in ENGINES]
    trained=[json.loads((args.work/t/f'{e}-{s}.json').read_text())
             for t in RECIPE for e in ENGINES for s in SEEDS]
    gaps=[difference(runs,t,k) for t,k in [('brief','exact'),('writing','nll'),('external','exact'),
                                        ('math','exact'),('math','number'),('dialogue','nll')]]
    extra=dict(library=LIBRARY,transfer=TRANSFER) if args.extended else {}
    save(args.out,dict(format=1,**extra,pythia=REV,model=MODEL,lessons=LESSONS,dialogue=DIALOGUE,seeds=SEEDS,
                       recipe=recipe(args.extended),training=trained,results=runs,differences=gaps))


if __name__=='__main__':
    main()
