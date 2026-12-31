"""Paired CPU reading experiment. Supply both support articles to both models.
SPDX-License-Identifier: MIT
"""
import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import random
import subprocess

from field_benchmark import (MODEL, PASSAGES, MEMBER_TEST, HOT_TEST, PASSAGE_RECIPE, SEEDS,
                             fit, prepare, lesson_hash, sha, save, chat)
from field_predict import native, read_adapter
from member_benchmark import ROOT, ENGINES, REV, reading_score, holdout

TASK = 'reading'
LIMIT = PASSAGE_RECIPE[TASK]['limit']
GROUPS = ['id', 'ko', 'bridge', 'comparison']


def material(base, root):
    data = subprocess.check_output(['node', ROOT/'scripts/passage-examples.mjs', base, root])
    if hashlib.sha256(data).hexdigest() != PASSAGES:
        raise ValueError('Reading curriculum changed. Use a new study.')
    return json.loads(data)


def tests(root):
    rows = holdout(root)['reading']
    path = root/'bridge-tests.json'
    if sha(path) != HOT_TEST:
        raise ValueError('Expected sealed two-article questions.')
    rows += json.loads(path.read_bytes())['test']
    if (Counter(group(r) for r in rows) != Counter({k: 32 for k in GROUPS})
            or len({r['key'] for r in rows}) != 128
            or not all(reading_score(r, r['answer'])['quoted'] for r in rows)):
        raise ValueError('Expected 128 unique keys with extractable reference answers.')
    return rows


def group(row):
    return row['kind'] if row['lang'] == 'en' else row['lang']


def predict(args, rows, engine, seed):
    path, digest = read_adapter(args.work, TASK, engine, seed)
    return native(args, args.work, TASK, TASK, engine, seed, ['--adapter', path] if path else [],
                  digest, LIMIT, [chat(TASK, r['question']) for r in rows], [r['key'] for r in rows])


def summarize(cases):
    out = {}
    for k in GROUPS:
        rows = [r for r in cases if r['group'] == k]
        out[k] = dict(count=len(rows), exact=sum(r['exact'] for r in rows), quoted=sum(r['quoted'] for r in rows))
    return out


def score(folder, rows, engine, seed):
    _, digest = read_adapter(folder, TASK, engine, seed)
    result = json.loads((folder/f'{TASK}-{engine}-{seed}-answers.json').read_bytes())
    if (result['meta'] != dict(task=TASK, engine=engine, seed=seed, source=TASK,
                               checkpoint=digest, lessons=lesson_hash(TASK), limit=LIMIT)
            or result['keys'] != [r['key'] for r in rows]):
        raise ValueError('Unexpected prediction metadata.')
    cases = [dict(id=r['key'], group=group(r), hash=hashlib.sha256(text.encode()).hexdigest(),
                  **reading_score(r, text)) for r, text in zip(rows, result['answers'], strict=True)]
    return dict(engine=engine, seed=seed, checkpoint=digest, cases=cases, summary=summarize(cases))


def intervals(results, replicates=5000):
    rng = random.Random(20261228)
    bins = {(r['engine'],r['seed']): r['cases'] for r in results}
    out = []
    for k in GROUPS:
        indices = [i for i, r in enumerate(results[0]['cases']) if r['group'] == k]
        d = [sum(bins['spyrm',s][i]['exact'] - bins['pythia',s][i]['exact']
                 for s in SEEDS)/len(SEEDS) for i in indices]
        n = len(d)
        boot = sorted(sum(rng.choices(d,k=n))/n for _ in range(replicates))
        out.append(dict(task=k, metric='exact', n=n, delta=sum(d)/n,
                        low=boot[int(.025*replicates)], high=boot[int(.975*replicates)]))
    return out


def report(folder, rows):
    results = [score(folder,rows,e,s) for s in (0,*SEEDS) for e in ENGINES]
    training = []
    for trial in results:
        engine, seed = trial['engine'], trial['seed']
        if not seed:
            continue
        row = json.loads((folder/f'{engine}-{seed}.json').read_bytes())
        training.append(dict(engine=engine, seed=seed, checkpoint=trial['checkpoint'],
                             **{k:row[k] for k in ('initial','validation','selectedStep','trainSeconds')}))
    return dict(format=1, task=TASK, model=MODEL, pythia=REV, seeds=SEEDS,
                train=PASSAGES, test=[MEMBER_TEST,HOT_TEST], recipe=PASSAGE_RECIPE[TASK],
                results=results, training=training, differences=intervals(results))


def main():
    p = argparse.ArgumentParser()
    p.add_argument('action', choices=['align','fit','predict','report'])
    p.add_argument('--base', type=Path, default=ROOT/'runtime/qwen2.5')
    p.add_argument('--runtime', type=Path, default=ROOT/'runtime')
    p.add_argument('--work', type=Path, required=True)
    p.add_argument('--pythia', default='pythia')
    p.add_argument('--engines', choices=ENGINES, nargs='+', default=ENGINES)
    p.add_argument('--seeds', type=int, choices=[0,*SEEDS], nargs='+')
    p.add_argument('--out', type=Path)
    args = p.parse_args()
    args.extended = False
    os.umask(0o077)
    os.environ.update(HF_HUB_OFFLINE='1', PYTHONDONTWRITEBYTECODE='1', TOKENIZERS_PARALLELISM='false')
    if sha(args.base/'model.safetensors') != MODEL:
        raise ValueError('Invalid model weights.')
    if args.action == 'report':
        if not args.out:
            p.error('Supply a destination with --out.')
        save(args.out, report(args.work, tests(args.runtime)))
        return
    if subprocess.check_output([args.pythia, '--version'], text=True).strip() != 'pythia 1.3.1':
        raise ValueError('Expected Pythia 1.3.1.')
    args.work.mkdir(parents=True, exist_ok=True)
    if args.action in ('align','fit'):
        if args.seeds and 0 in args.seeds:
            p.error('0 is reserved for the untrained models.')
        data = material(args.base,args.runtime)
        prepare(args.base, args.pythia, args.work, TASK, data)
        print('Aligned', TASK, flush=True)
        if args.action == 'fit':
            for s in args.seeds or SEEDS:
                for e in args.engines if s == 42 else reversed(args.engines):
                    fit(args, args.work, TASK, data, e, s)
    else:
        rows = tests(args.runtime)
        for s in args.seeds or [0,*SEEDS]:
            for e in args.engines if s != 91 else reversed(args.engines):
                predict(args,rows,e,s)


if __name__ == '__main__':
    main()
