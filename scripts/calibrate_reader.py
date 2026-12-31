"""Reproduce the span-reader decision rule on TyDi QA train only.
Validation text is used only as a list of exclusions. SPDX-License-Identifier: MIT
"""
import argparse
import json
from pathlib import Path
import sys

from document_check import LANGS, bridge, digest, has_answer, keys, normalize, read, shown
from span_reader import Reader


def calibration(root):
    training = read(root, 'train')
    reserved = set()
    for row in read(root, 'validation'):
        reserved.update(keys(row))
    for source,lang in LANGS.items():
        candidates = [r for r in training if r['id'].split('-')[0]==source]
        candidates.sort(key=lambda r:digest('28/gate/'+r['question']))
        picks = []
        docs = {}
        for c in candidates:
            if reserved.intersection(keys(c)):
                continue
            key = digest(c['context'])
            docs[key] = ' '.join(c['context'].split())
            if len(picks)<90:
                answers = [a.strip() for a in c['answers']['text'] if a.strip()]
                if not answers or not has_answer(docs[key], answers):
                    continue
                picks.append(dict(question=c['question'], gold=key, answers=answers))
                reserved.update(keys(c))
            if len(docs)>=420:
                break
        if len(picks)!=90 or len(docs)!=420:
            raise ValueError('Expected 90 questions over 420 passages per language.')
        files = [[] for _ in range(10)]
        for k,s in sorted(docs.items()):
            files[int(k[-6:],16)%10].append(dict(key=k,text=s))
        questions = []
        for q in picks:
            for flag in (False,True):
                remove = [k for k,t in docs.items() if k==q['gold'] or any(
                    normalize(s) in normalize(t) for s in q['answers'])] if flag else []
                questions.append(dict(**q,lang=lang,remove=remove))
        yield dict(lang=lang,files=files,questions=questions)


def trials(root, model):
    dataset = list(calibration(root))
    refs = bridge('prepare',[dict(lang=d['lang'], files=d['files'], questions=[
        dict(question=q['question'],remove=q['remove']) for q in d['questions']]) for d in dataset])
    cases = [q for d in dataset for q in d['questions']]
    reader = Reader(model)
    evaluated = [[] for _ in cases]
    batch, indices, order = [], [], []
    for j,(q,row) in enumerate(zip(cases,refs,strict=True)):
        pool = row['refs']
        question = q['question']
        scores = reader.candidates(question,[r['quote'] for r in pool]) if pool else []
        for score,i,value in scores:
            batch.append(dict(question=question,refs=pool,mode='span',
                              raw='['+str(i+1)+'] '+json.dumps(value,ensure_ascii=False)))
            indices.append(j)
            order.append((score,i))
        if (j+1)%60==0:
            print(j+1,'/',len(cases),file=sys.stderr,flush=True)
    checked = bridge('check',batch)
    flags = shown([cases[j] for j in indices],checked)
    for j,(score,rank),outcome in zip(indices,order,flags,strict=True):
        evaluated[j].append(dict(score=score, rank=rank, **outcome))
    return [dict(lang=q['lang'],removed=bool(q['remove']),candidates=v)
            for q,v in zip(cases,evaluated,strict=True)]


def statistics(rows, penalty, cutoff):
    exact, cited, returned, unsupported = 0,0,0,0
    for row in rows:
        choices = row['candidates']
        if not choices:
            continue
        def key(v):
            return v['score'] - penalty*v['rank']
        result = max(choices, key=key)
        if not result['answered'] or key(result)<cutoff:
            continue
        if row['removed']:
            unsupported += 1
        else:
            exact += result['exactWithSource']
            cited += result['citedAnswer']
            returned += 1
    return dict(penalty=penalty,cutoff=cutoff,exact=exact,cited=cited,
                returned=returned,unsupported=unsupported)


def grid(rows):
    if len(rows)!=540 or sum(r['removed'] for r in rows)!=270:
        raise ValueError('Incomplete calibration.')
    options = [statistics(rows,p,k) for p in range(5) for k in range(9)]
    baseline = options[0]
    # Keep at least 96% of baseline exact matches, then minimize the
    # number of answers on controls. Use the smallest constants on a tie.
    ok = [v for v in options if v['exact']*100 >= 96*baseline['exact']]
    winner = min(ok,key=lambda v:(v['unsupported'],-v['exact'],-v['cited'],v['penalty'],v['cutoff']))
    return dict(questions=270, controls=270, baseline=baseline, selected=winner, options=options)


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--data',type=Path,required=True)
    cli.add_argument('--reader',type=Path,required=True)
    args=cli.parse_args()
    print(json.dumps(grid(trials(args.data,args.reader)),indent=2))
