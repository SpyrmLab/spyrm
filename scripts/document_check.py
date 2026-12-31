"""Reproduce the multilingual document test, including evidence-removal controls.
Run with --help for the offline inputs. No documents or raw replies in the report.
SPDX-License-Identifier: MIT
"""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys
from tempfile import TemporaryDirectory
import unicodedata

from reader_cpu import digest, fingerprint, BASE, HERE
from reader_lesson import read, LANGS, keys, FILES

K = 24
SEED = 42
NATIVE = 'pythia-ask'
SHARED = 'pythia-shared'
LOCAL = 'spyrm-qwen'
SPAN = 'spyrm-span'
ENGINES = [NATIVE, SHARED, LOCAL, SPAN]
FIELDS = ['answered', 'contains', 'citedFile', 'citedAnswer', 'exact', 'exactWithSource']


def normalize(text):
    return ' '.join(unicodedata.normalize('NFKC', text).casefold().split())


def has_answer(text, answers):
    body = normalize(text)
    # Do not count a short number inside a different number or Latin word.
    for gold in map(normalize, answers):
        if not gold:
            continue
        start = r'(?<![a-z0-9])' if re.match('[a-z0-9]',gold) else ''
        end = r'(?![a-z0-9])' if re.match('[a-z0-9]',gold[-1]) else ''
        if re.search(start + re.escape(gold) + end,body):
            return True
    return False


def split(rows):
    # The first 112 questions per language were used in earlier reading
    # experiments. The next 24 distinct articles were used in the CPU study.
    used = set()
    pools = {}
    for name, lang in LANGS.items():
        data = [r for r in rows if r['id'].split('-')[0]==name]
        pool = [r for r in data if int(digest(r['context'])[:8],16)%3]
        pool.sort(key=lambda r:digest('Spyrm27/'+r['question']))
        for r in pool[:112]:
            used.update(keys(r))
        pools[lang] = (pool[112:],data)
    for pool,_ in pools.values():
        taken=0
        for r in pool:
            if used.intersection(keys(r)):
                continue
            used.update(keys(r))
            taken+=1
            if taken==24:
                break
        if taken!=24:
            raise ValueError('Check the earlier CPU split.')
    for lang,(pool,data) in pools.items():
        texts={digest(r['context']):' '.join(r['context'].split()) for r in data}
        files=[[] for _ in range(10)]
        for key,body in sorted(texts.items()):
            files[int(key[-6:],16)%10].append(dict(key=key,text=body))
        selected=[]
        for r in sorted(pool,key=lambda q:digest('Spyrm28/doc/'+q['question'])):
            if used.intersection(keys(r)):
                continue
            used.update(keys(r))
            source=digest(r['context'])
            answers=sorted({s.strip() for s in r['answers']['text'] if s.strip()})
            if not answers or not has_answer(texts[source],answers):
                raise ValueError('Missing gold answer.')
            selected.append(dict(question=r['question'],gold=source,answers=answers))
            if len(selected)==K:
                break
        if len(selected)!=K:
            raise ValueError('Insufficient unused articles.')
        questions=[]
        for missing in [False,True]:
            for q in selected:
                remove=[k for k,t in texts.items() if k==q['gold'] or any(
                    normalize(g) in normalize(t) for g in q['answers'])] if missing else []
                questions.append(dict(**q,lang=lang,remove=remove))
        yield dict(lang=lang,questions=questions,files=files)


def bridge(command, data):
    result=subprocess.run(['node',HERE/'document_check.mjs',command],check=True,
        input=json.dumps(data).encode(),stdout=subprocess.PIPE)
    return json.loads(result.stdout)


def parse_native(body):
    # Do not give the model credit for the 'From' line, warning or appended
    # --show excerpts. 'It looked in ...' is a search trace, not a citation.
    body=body.replace('\r\n','\n').strip()
    blocks=re.split(r'(?m)^\[(read-\d\d\.txt)(?:[^\]\n]*)\]\s*$',body)
    front=blocks[0].strip()
    footer=re.search(r'(?m)^(From |It looked in )(?=read-\d\d\.txt)',front)
    if footer:
        answer=front[:footer.start()].strip()
        meta=front[footer.start():].splitlines()[0]
    else:
        if '\n\n[' in body and len(blocks)==1:
            raise ValueError('Unknown excerpt format, inspect the Pythia output.')
        answer=front
        meta=''
    cited=set(re.findall(r'read-\d\d\.txt', meta)) if meta.startswith('From ') else set()
    quotes=[(k,v) for k,v in zip(blocks[1::2],blocks[2::2]) if k in cited]
    return answer,cited,quotes


class AskFailed(Exception):
    """An unsuccessful native request counts as a failed turn."""

    def __init__(self, code):
        self.code = code
        super().__init__('Document CLI failed with exit code '+str(code))


def cmd(job,root):
    result=subprocess.run(list(map(str,job)),capture_output=True,cwd=root,timeout=1800 if '--prompts' in job else 360,text=True,encoding='utf8')
    if result.returncode:
        if job[1]=='ask' and result.returncode==101 and 'panicked at' in result.stderr:
            raise AskFailed(result.returncode)
        raise RuntimeError('A required CLI did not complete ('+str(result.returncode)+').')
    return result.stdout


def marks(q,value,cited,quoted):
    if q['remove']:
        return dict(answered=bool(cited and value.strip()))
    span=has_answer(value,q['answers'])
    clean=lambda s:normalize(s).rstrip('.?!。').strip()
    exact=bool(value.strip()) and any(clean(a)==clean(value) for a in q['answers'])
    return dict(answered=bool(cited and value.strip()),contains=span,citedFile=cited,
                citedAnswer=span and quoted,exact=exact,exactWithSource=exact and quoted)


def score_native(q,raw):
    value,files,passages=parse_native(raw)
    doc='read-%02d.txt'%(int(q['gold'][-6:],16)%10)
    right=doc in files
    quote=any(k==doc and has_answer(s,q['answers']) for k,s in passages)
    m=marks(q,value,right,quote)
    m['answered']=bool(files and value.strip())
    return m


def shown(cases,rows):
    out=[]
    for q,item in zip(cases,rows,strict=True):
        refs=item['evidence']
        doc=str(int(q['gold'][-6:],16)%10)
        right=any(r['id']==doc for r in refs)
        quote=any(r['id']==doc and has_answer(r['quote'],q['answers']) for r in refs)
        m=marks(q,item['value'],right,quote)
        m['answered']=bool(refs and item['value'].strip())
        out.append(m)
    return out


def render(dossier,q,folder):
    names=[]
    remove=set(q['remove'])
    for i,file in enumerate(dossier['files']):
        content='\n\n'.join(r['text'] for r in file if r['key'] not in remove)
        if not content:
            continue
        name='read-%02d.txt'%i
        (folder/name).write_text(content,encoding='utf8')
        names.append(name)
    return names


def evaluate(a,temp):
    if fingerprint(a.base/'model.safetensors')!=BASE:
        raise ValueError('Expected the pinned Qwen2.5-0.5B-Instruct model.')
    cli=a.pythia.resolve()
    if cmd([cli,'--version'],temp).strip()!='pythia 1.9.0':
        raise ValueError('Use Pythia 1.9.0.')
    data=list(split(read(a.data,'validation')))
    cases=[q for d in data for q in d['questions']]
    # Only search texts, queries and removals cross the preparation boundary.
    inputs=[dict(lang=d['lang'],files=d['files'],questions=[dict(question=q['question'],
        remove=q['remove']) for q in d['questions']]) for d in data]
    refs=bridge('prepare',inputs)
    base=a.base.resolve()
    results={}
    def status(k,n):
        print(k,n,'/',len(cases),file=sys.stderr,flush=True)
    def check(name,answers):
        rows=bridge('check',[dict(question=q['question'],refs=row['refs'],raw=value,
            mode='span' if name==SPAN else 'generative') for q,row,value in zip(cases,refs,answers,strict=True)])
        results[name]=shown(cases,rows)
        status(name,len(rows))
    # Run the actual local extractive model, including its no-answer gate.
    from span_reader import Reader, MIN_MARGIN
    reader=Reader(a.reader.resolve())
    raw=[]
    for q,row in zip(cases,refs,strict=True):
        p=[r['quote'] for r in row['refs']]
        idx,value=reader.answer(dict(question=q['question'],passages=p)) if p else (-1,'')
        raw.append(('['+str(idx+1)+'] '+json.dumps(value,ensure_ascii=False)) if value else '')
        if len(raw)%12==0:status(SPAN,len(raw))
    del reader
    check(SPAN,raw)
    # The same new excerpts and prompt go through two independent runtimes.
    prompts=[r['prompt'] for r in refs]
    examples=temp/'inputs.jsonl'
    examples.write_text(''.join(json.dumps({'prompt':p})+'\n' for p in prompts if p),encoding='utf8')
    reply=cmd([sys.executable,'-B',HERE/'generate.py','predict','--base',base,'--device','cpu',
        '--prompts',examples,'--max-tokens',128],temp)
    values=iter(json.loads(reply.strip().splitlines()[-1])['predictions'])
    check(LOCAL,[next(values) if p else '' for p in prompts])
    if next(values,None) is not None:
        raise ValueError('Too many predictions.')
    raw=[]
    for p in prompts:
        if p:
            text=cmd([cli,'generate',base,'--prompt',p,'--cpu','--temp','0','--repeat','1','--seed',SEED,'--max','128'],temp)
            if not text.startswith(p):
                raise ValueError('Unexpected generation prefix.')
            raw.append(text[len(p):])
        else:
            raw.append('')
        if len(raw)%12==0:status(SHARED,len(raw))
    check(SHARED,raw)
    results[NATIVE]=[]
    failures={}
    for dossier in data:
        for q in dossier['questions']:
            names=render(dossier,q,temp)
            if q['question'].startswith('-') or not names:
                raise ValueError('Unsupported argument.')
            try:
                body=cmd([cli,'ask',*names,q['question'],'--model',base,'--show','--cpu',
                    '--temp','0','--max',128,'--seed',SEED],temp)
                outcome=score_native(q,body)
            except AskFailed as exc:
                failures[len(results[NATIVE])]=exc.code
                outcome=marks(q,'',False,False)
            results[NATIVE].append(outcome)
            if len(results[NATIVE])%12==0:status(NATIVE,len(results[NATIVE]))
    records=[]
    for i,q in enumerate(cases):
        records.append(dict(lang=q['lang'],missing=bool(q['remove']),questionSha256=digest(q['question']),
            promptSha256=digest(prompts[i]),results={k:results[k][i] for k in ENGINES},
            errors={NATIVE:failures[i]} if i in failures else {}))
    return dict(format=1,model=BASE,validation=FILES['validation'][1],pythia='1.9.0',
                reader=fingerprint(a.reader/'model.safetensors'),margin=MIN_MARGIN,records=records,totals=tally(records))


def tally(rows):
    total={}
    if len(rows)!=K*6:
        raise ValueError('Incomplete benchmark.')
    for lang in LANGS.values():
        good=[r for r in rows if r['lang']==lang and r['missing'] is False]
        negative=[r for r in rows if r['lang']==lang and r['missing'] is True]
        if len(good)!=K or len(negative)!=K or len({r['questionSha256'] for r in good})!=K or (
                [r['questionSha256'] for r in good]!=[r['questionSha256'] for r in negative]):
            raise ValueError('Unpaired questions.')
        for r in good+negative:
            if set(r['results'])!=set(ENGINES):
                raise ValueError('Missing model.')
            if r['errors'] and (r['errors']!={NATIVE:101} or any(r['results'][NATIVE].values())):
                raise ValueError('Incorrect CLI failure flags.')
            for result in r['results'].values():
                if set(result)!=({'answered'} if r['missing'] else set(FIELDS)) or any(
                        not isinstance(v,bool) for v in result.values()):
                    raise ValueError('Invalid answer flags.')
                if not r['missing'] and result['exactWithSource'] and not (result['exact'] and result['citedFile']):
                    raise ValueError('Bad evidence flags.')
        total[lang]={k:dict({field:sum(r['results'][k][field] for r in good) for field in FIELDS},
            negativeAnswers=sum(r['results'][k]['answered'] for r in negative),
            failures=sum(k in r['errors'] for r in good),
            negativeFailures=sum(k in r['errors'] for r in negative)) for k in ENGINES}
    return total


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data',type=Path)
    parser.add_argument('--pythia',type=Path)
    parser.add_argument('--base',type=Path)
    parser.add_argument('--reader',type=Path)
    args=parser.parse_args()
    if not any(vars(args).values()):
        report=json.loads((HERE.parent/'docs/document-check.json').read_text(encoding='utf8'))
        if tally(report['records'])!=report['totals']:
            raise ValueError('Totals do not match.')
        for lang,entries in report['totals'].items():
            print(lang,[(k,v['exactWithSource'],v['citedAnswer'],v['negativeAnswers']) for k,v in entries.items()])
    elif not all(vars(args).values()):
        parser.error('Supply --data --pythia --base --reader together.')
    else:
        with TemporaryDirectory(prefix='spyrm-qa-') as folder:
            print(json.dumps(evaluate(args,Path(folder)),indent=2))
