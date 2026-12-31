"""Optional diagnostic for the 256-token ceiling, verified against the field run.
SPDX-License-Identifier: MIT
"""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import sys

import field_benchmark as fb
from field_predict import read_adapter
from release_native import ROOT, read, need, immutable, digest
from release_scores import reference, ORIGINAL

WRITING=('writing','dialogue')
LIMIT=256

def check(counts,n):
    need(len(counts)==n and all(type(c) is int and 0<=c<=LIMIT for c in counts),
         'Missing or invalid native token count.')
    return counts

def logged(text,n):
    return check([int(c) for c in re.findall(r'^\[(\d+) tokens, [\d.]+ tok/s\]$',text,re.M)],n)

def replayed(reply,expected):
    need(reply['kind']=='done' and reply['trimmed'] is False and reply['predictions']==expected,
         'The CPU replay must reproduce every original answer exactly.')
    return check(reply['tokens'],len(expected))

def bound(batch,counts):
    need(batch['task'] in WRITING and batch['limit']==LIMIT)
    check(counts,len(batch['cases']))
    return dict(task=batch['task'],seed=batch['seed'],engine=batch['engine'],checkpoint=batch['checkpoint'],
                cases=[dict(id=r['id'],hash=r['hash'],generated=n,capped=n==LIMIT)
                       for r,n in zip(batch['cases'],counts,strict=True)])

def inputs(args,data,batch):
    engine,task,seed=(batch[k] for k in ('engine','task','seed'))
    name=f'{task}-{engine}-{seed}'
    folder=args.field/task
    adapter,checkpoint=read_adapter(folder,task,engine,seed)
    old=read(folder/(name+'-answers.json'))
    need(old['meta']==dict(task=task,source=task,engine=engine,seed=seed,checkpoint=checkpoint,
                            lessons=fb.lesson_hash(task),limit=LIMIT) and checkpoint==batch['checkpoint'],
         'Use the original field checkpoints.')
    rows=data['lessons'][task]['test']
    keys=[r['key'] for r in rows]
    need(old['keys']==keys==[x['id'] for x in batch['cases']])
    answers=old['answers']
    need([sha256(v.strip().encode()).hexdigest() for v in answers]==[r['hash'] for r in batch['cases']],
         'These are not the field answers.')
    prompts=[fb.chat(task,r['question']) for r in rows]
    return name,answers,prompts,adapter

def lengths(args,data,batch):
    name,answers,prompts,adapter=inputs(args,data,batch)
    if batch['engine']=='pythia':
        log=args.field/batch['task']/(name+'.txt')
        return logged(log.read_text(),len(answers))
    counts=[]
    for i in range(0,len(answers),12):
        prefix=args.work/(name+'-'+str(i))
        target=prefix.with_suffix('.json')
        messages=prompts[i:i+12]
        expected=answers[i:i+12]
        stamp=digest([batch['checkpoint'],messages,expected,fb.sha(fb.GENERATE),LIMIT])
        if target.exists():
            cached=read(target)
            need(cached['stamp']==stamp,'Changed input to the replay.')
            n=check(cached['tokens'],len(expected))
        else:
            path=prefix.with_suffix('.jsonl')
            fb.lines(path,[dict(prompt=m) for m in messages])
            option=['--adapter',adapter] if adapter else []
            result=fb.call([sys.executable,'-B',fb.GENERATE,'predict','--base',args.base,*option,
                            '--prompts',path,'--device','cpu','--max-tokens',LIMIT],prefix.with_suffix('.log'))
            n=replayed(json.loads(result.strip().splitlines()[-1]),expected)
            immutable(target,dict(stamp=stamp,tokens=n))
        counts.extend(n)
        print('Verified',name,len(counts),'/',len(answers),flush=True)
    return counts

def main(args):
    os.umask(0o077)
    os.environ.update(PYTHONDONTWRITEBYTECODE='1',HF_HUB_OFFLINE='1',TOKENIZERS_PARALLELISM='false')
    need(fb.sha(args.base/'model.safetensors')==fb.MODEL,'Expected the study weights.')
    data=fb.read_packs(args.lessons,WRITING)
    original=reference()['runs']
    batches=[original[t,e,s] for e in ('pythia','spyrm') for t in WRITING for s in (0,*fb.SEEDS)]
    for batch in batches:
        inputs(args,data,batch)
        if batch['engine']=='pythia':lengths(args,data,batch)
    if args.check:
        print('Verified input counts and all 240 prior records.')
        return
    args.work.mkdir(parents=True,exist_ok=True)
    rows=[bound(r,lengths(args,data,r)) for r in batches]
    need(sum(len(r['cases']) for r in rows)==240)
    record=dict(format=1,reference=ORIGINAL,limit=LIMIT,results=rows)
    immutable(args.work/'lengths.json',record)
    if args.attach:
        study=read(args.attach)
        need(study['reference']==ORIGINAL and study['version']=='1.5.0' and 'referenceLengths' not in study)
        need(len(study['results'])==30 and study['answers']==1056)
        immutable(args.work/'with-lengths.json',dict(**study,referenceLengths=record))

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--base',type=Path,default=ROOT/'runtime/qwen2.5')
    p.add_argument('--field',type=Path,default=ROOT/'runtime/comparisons/field/work')
    p.add_argument('--lessons',type=Path,default=ROOT/'runtime/lessons.json')
    p.add_argument('--work',type=Path,required=True)
    p.add_argument('--check',action='store_true')
    p.add_argument('--attach',type=Path,help='Attach counts to a completed release_native report in a new file')
    main(p.parse_args())
