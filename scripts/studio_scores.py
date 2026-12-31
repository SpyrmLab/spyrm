"""Score unassisted Studio responses separately. SPDX-License-Identifier: MIT"""
import argparse
import hashlib
import json
from pathlib import Path

from field_scores import TASKS, grade, lesson_hash, read_packs, save, sha, summarize
from field_benchmark import TRANSFER


def digest(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()


def measure(work, data, runner, task, extended=False, short=False):
    part=json.loads((work/(task+'.json')).read_text(encoding='utf8'))
    meta=part['meta']
    kind='brief' if task=='external' else task
    limit=384 if short else 512 if kind=='brief' else 1024
    if (meta['format'],meta['limit'],meta['seed'],meta['task'],meta['kind'],meta['lessons'],meta['runner'])!=(
            1,limit,42,task,kind,TRANSFER if extended else lesson_hash(task),runner):
        raise ValueError('Use the matching Studio version and benchmark split.')
    source=data['external'] if task=='external' else data['lessons'][task]['test']
    scores=[]
    keys=[]
    for row,answer in zip(source,part['rows'],strict=True):
        question=row['prompt' if task=='external' else 'question'].strip()
        text=answer['text']
        if answer['key']!=row['key'] or not text.strip() or digest(question)!=answer['input'] or digest(text)!=answer['output']:
            raise ValueError('Mismatched response.')
        scores.append(grade(task,row,text))
        keys.append(row['key'])
    if task in ('writing','dialogue'):
        totals=dict(count=len(scores),prose=sum(r['prose'] for r in scores),words=sum(r['words'] for r in scores),
                    repeat=round(sum(r['repeat'] for r in scores)/len(scores),7))
    else:
        totals=summarize(task,scores,keys)
    if task=='math':
        # This Studio prompt asks for an answer with units. No #### instruction.
        del totals['exact'],totals['marked']
        totals.update(equations=sum(r['equations'] for r in part['rows']),
                      withEquations=sum(int(r['equations']>0) for r in part['rows']),
                      incorrect=sum(r['incorrect'] for r in part['rows']))
    totals['clipped']=sum(bool(r['usage'].get('clipped')) for r in part['rows'])
    return dict(meta=meta,totals=totals,answers=[r['output'] for r in part['rows']])


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--lessons',type=Path,required=True)
    parser.add_argument('--work',type=Path,required=True)
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--extended',action='store_true')
    parser.add_argument('--short',action='store_true')
    args=parser.parse_args()
    data=read_packs(args.lessons,TASKS,args.extended)
    runner=sha(Path(__file__).resolve().parents[1]/'compose.mjs')
    results=[measure(args.work,data,runner,task,args.extended,args.short) for task in TASKS]
    if len(set(r['meta']['model'] for r in results))!=1:
        raise ValueError('Changed instructor.')
    save(args.out,dict(format=1,results=results))
