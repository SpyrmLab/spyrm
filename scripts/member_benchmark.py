"""Paired native CPU training on the six real first-rotation mixtures.
No review requests, reference completions, tools or teacher during decode.
SPDX-License-Identifier: MIT
"""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import random
import subprocess
import sys
from tempfile import TemporaryDirectory
import unicodedata

from field_benchmark import (MODEL, MIXED, MEMBER_RECIPE, MEMBERS, MEMBER_TEST, SEEDS,
                             GENERATE, chat, call, prepare, fit, sha, lines, save, lesson_hash)
from field_predict import native, read_adapter
from field_scores import ENGINES, REV, convert, grade

ROOT=Path(__file__).resolve().parents[1]
LIMITS={'writing':768,'reading':64}


def material(base,root):
    data=subprocess.check_output(['node',ROOT/'scripts/member-examples.mjs',base,root])
    if hashlib.sha256(data).hexdigest()!=MIXED:
        raise ValueError('Training mix changed. Choose a new study.')
    return json.loads(data)


def holdout(root):
    path=root/'member-tests.json'
    if sha(path)!=MEMBER_TEST:
        raise ValueError('Expected sealed examples.')
    data=json.loads(path.read_bytes())
    return dict(writing=data['writing'],reading=data['reading']['id']+data['reading']['ko'])


def question(task,row):
    return chat('dialogue' if task=='reading' else 'writing',row['question'])


def predict(args,tests,name,engine,seed):
    folder=args.work/(name if seed else 'base')
    folder.mkdir(exist_ok=True,parents=True)
    path,digest=read_adapter(folder,name,engine,seed)
    for task,rows in tests.items():
        native(args,folder,task,name,engine,seed,['--adapter',path] if path else [],
               digest,LIMITS[task],[question(task,r) for r in rows],[r['key'] for r in rows])


def likelihood(args,folder,path,digest,rows,answers,engine):
    # Only compute likelihood on held-out long prose. Compare the initial
    # decoded text with the native Pythia binary before trusting PEFT NLL.
    with TemporaryDirectory(dir=folder) as temp:
        dest=Path(temp)
        checks=None
        if path and engine=='pythia':
            convert(path,dest,args.base)
            path=dest
        options=['--adapter',path] if path else []

        def invoke(cmd,extra):
            output=call([sys.executable,'-B',GENERATE,cmd,'--device','cpu','--base',args.base,
                         *options,*extra],folder/'assess.log')
            result=json.loads(output.strip().splitlines()[-1])
            if result['kind']!='done':
                raise ValueError('Incomplete likelihood evaluation.')
            return result

        if path and engine=='pythia':
            prompts=dest/'prompts.jsonl'
            lines(prompts,[dict(prompt=question('writing',r)) for r in rows[:3]])
            raw=invoke('predict',['--prompts',prompts,'--max-tokens',24])
            checks=[bool(output) and native_text.startswith(output) for output,native_text in
                    zip(raw['predictions'],answers[:3],strict=True)]
            if not all(checks):
                raise ValueError('Check PEFT conversion against '+digest)
        data=dest/'review.jsonl'
        lines(data,[dict(prompt=question('writing',r),completion=r['answer']) for r in rows])
        measured=invoke('assess',['--examples',data])
        if len(measured['rows'])!=len(rows):
            raise ValueError('Missing reference losses.')
        return measured['rows'],checks


def canonical(text):
    return ' '.join(unicodedata.normalize('NFC',text).lower().split())


def reading_score(row,text):
    # Preserve punctuation. Do not turn explanatory prose into a pass.
    ref,answer=map(canonical,(row['answer'],text))
    return dict(exact=ref==answer,quoted=bool(answer) and answer in canonical(row['question'].split('\n\n')[-2]))


def summary(cases):
    rows=[r for r in cases if r['task']=='writing']
    n=sum(r['tokens'] for r in rows)
    prose=dict(count=len(rows),loss=sum(r['nll'] for r in rows)/n,
               prose=sum(r['prose'] for r in rows),words=sum(r['words'] for r in rows)/len(rows),
               repeat=sum(r['repeat'] for r in rows)/len(rows))
    result=dict(writing=prose)
    for lang in ('id','ko'):
        rows=[r for r in cases if r['lang']==lang]
        result[lang]=dict(count=len(rows),exact=sum(r['exact'] for r in rows),quoted=sum(r['quoted'] for r in rows))
    return result


def score(args,tests,name,engine,seed):
    folder=args.work/(name if seed else 'base')
    path,digest=read_adapter(folder,name,engine,seed)
    records=[]
    checks=None
    for task,rows in tests.items():
        response=json.loads((folder/f'{task}-{engine}-{seed}-answers.json').read_bytes())
        if (response['meta']!=dict(task=task,engine=engine,seed=seed,source=name,checkpoint=digest,
                                  lessons=lesson_hash(name),limit=LIMITS[task])
                or response['keys']!=[r['key'] for r in rows] or len(response['answers'])!=len(rows)):
            raise ValueError('Wrong or missing rows.')
        if task=='writing':
            values,checks=likelihood(args,folder,path,digest,rows,response['answers'],engine)
        for i,(r,text) in enumerate(zip(rows,response['answers'],strict=True)):
            details=reading_score(r,text) if task=='reading' else dict(**grade('writing',r,text),**values[i])
            records.append(dict(id=r['key'],lang=r['lang'],task=task,
                                hash=hashlib.sha256(text.encode('utf8')).hexdigest(),**details))
    return dict(member=name,engine=engine,seed=seed,checkpoint=digest,parity=checks,
                summary=summary(records),cases=records)


def intervals(results,replicates=5000):
    # Each held-out question counts once. Average model/seed differences
    # before bootstrapping questions, preserving all pairs.
    result=[]
    rng=random.Random(20261228)
    bins={(r['member'],r['seed'],r['engine']):r for r in results}
    for group in ('id','ko','writing'):
        indices=[i for i,r in enumerate(results[0]['cases']) if r['lang']==group or r['task']==group]
        metric='prose' if group=='writing' else 'exact'
        def value(engine,i):
            return sum(bins[(k,seed,engine)]['cases'][i][metric] for k in MEMBERS for seed in SEEDS)/(len(MEMBERS)*len(SEEDS))
        deltas=[value('spyrm',i)-value('pythia',i) for i in indices]
        n=len(indices)
        boot=sorted(sum(rng.choices(deltas,k=n))/n for _ in range(replicates))
        result.append(dict(task=group,metric=metric,n=n,delta=sum(deltas)/n,
                           low=boot[int(.025*replicates)],high=boot[int(.975*replicates)]))
    # Long answers vary in length. Pair reference token sums at the
    # question level before resampling and recompute the ratio each time.
    slots=[i for i,r in enumerate(results[0]['cases']) if r['task']=='writing']
    paired=[]
    for i in slots:
        pairs=[(bins[k,s,'spyrm']['cases'][i],bins[k,s,'pythia']['cases'][i])
               for k in MEMBERS for s in SEEDS]
        counts={row['tokens'] for pair in pairs for row in pair}
        if len(counts)!=1:
            raise ValueError('Reference token counts differ across checkpoints.')
        paired.append((sum(a['nll']-b['nll'] for a,b in pairs)/len(pairs),counts.pop()))

    def weighted(pool):
        return sum(loss for loss,_ in pool)/sum(n for _,n in pool)
    n=len(paired)
    boot=sorted(weighted(rng.choices(paired,k=n)) for _ in range(replicates))
    result.append(dict(task='writing',metric='nll',n=n,delta=weighted(paired),
                       low=boot[int(.025*replicates)],high=boot[int(.975*replicates)]))
    return result


def report(args,tests):
    results=[score(args,tests,'base',engine,0) for engine in ENGINES]
    training=[]
    for name in MEMBERS:
        for seed in SEEDS:
            for engine in ENGINES:
                trial=score(args,tests,name,engine,seed)
                results.append(trial)
                row=json.loads((args.work/name/f'{engine}-{seed}.json').read_bytes())
                training.append(dict(member=name,engine=engine,seed=seed,checkpoint=trial['checkpoint'],
                                     **{k:row[k] for k in ('initial','validation','selectedStep','trainSeconds')}))
    if len(training)!=24 or any(not math.isfinite(r['validation']) for r in training):
        raise ValueError('Incomplete study.')
    return dict(format=1,task='members',model=MODEL,pythia=REV,train=MIXED,test=MEMBER_TEST,
                members=MEMBERS,seeds=SEEDS,recipe=MEMBER_RECIPE['Echo'],limits=LIMITS,
                differences=intervals(results),training=training,results=results)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('action',choices=['align','fit','predict','report'])
    parser.add_argument('--base',type=Path,default=ROOT/'runtime/qwen2.5')
    parser.add_argument('--runtime',type=Path,default=ROOT/'runtime')
    parser.add_argument('--work',type=Path,required=True)
    parser.add_argument('--pythia',default='pythia')
    parser.add_argument('--members',choices=MEMBERS,nargs='+',default=MEMBERS)
    parser.add_argument('--seeds',type=int,choices=[0,*SEEDS],nargs='+')
    parser.add_argument('--engines',choices=ENGINES,nargs='+',default=ENGINES)
    parser.add_argument('--out',type=Path)
    args=parser.parse_args()
    args.extended=False
    os.umask(0o077)
    os.environ.update(HF_HUB_OFFLINE='1',PYTHONDONTWRITEBYTECODE='1',TOKENIZERS_PARALLELISM='false')
    if sha(args.base/'model.safetensors')!=MODEL:
        raise ValueError('Invalid model weights.')
    if args.action=='report':
        if not args.out:
            parser.error('Supply a destination with --out.')
        save(args.out,report(args,holdout(args.runtime)))
        return
    if subprocess.check_output([args.pythia,'--version'],text=True).strip()!='pythia 1.3.1':
        raise ValueError('Expected Pythia 1.3.1.')
    if args.action in ('align','fit'):
        if args.seeds and 0 in args.seeds:
            parser.error('0 is reserved for the untrained models.')
        batches=material(args.base,args.runtime)
        for name in args.members:
            folder=args.work/name
            folder.mkdir(exist_ok=True,parents=True)
            prepare(args.base,args.pythia,folder,name,batches[name])
            print('Aligned',name,flush=True)
            if args.action=='fit':
                for seed in args.seeds or SEEDS:
                    for engine in (args.engines if seed==42 else reversed(args.engines)):
                        fit(args,folder,name,batches[name],engine,seed)
    else:
        tests=holdout(args.runtime)
        for seed in args.seeds or (0,*SEEDS):
            for name in args.members if seed else ['base']:
                for engine in (args.engines if seed!=91 else reversed(args.engines)):
                    predict(args,tests,name,engine,seed)


if __name__=='__main__':
    main()
