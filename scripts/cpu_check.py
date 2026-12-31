"""Collect or verify the short CPU comparison without exporting local logs or weights."""
# SPDX-License-Identifier: MIT
import hashlib
import json
import math
import random
import statistics
import sys
from pathlib import Path

import benchmark as b

ROOT = Path(__file__).resolve().parents[1]
ENGINES = {'spyrm': '0.28.0', 'pythia': '1.9.0'}
TASKS = ['tickets', 'notice', 'travel']
BASE = '5af571cbf074e6d21a03528d2330792e532ca608f24ac70a143f6b369968ab8c'
HEADER = dict(format=1, engines=ENGINES, device='cpu', baseModel='HuggingFaceTB/SmolLM2-135M-Instruct',
              baseSha256=BASE, seeds=b.SEEDS, date='2026-12-30',
              pythiaCommit='d1c9080edc2a02de783e86cad9d1a1a5dc3a722c',
              pythiaArchiveSha256='f3861d610259bc17933ea30ebab5a676d3cc287792bd0051a399e9677d378dc7',
              pythiaBinarySha256='2ab38708211647f978e50ff721feb8641cbfa9b3b8a0390b0084219f8fb79168')


def need(ok, why):
    if not ok:
        raise ValueError(why)


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def collect(work, header=HEADER):
    """Take one run record per engine, seed and task. Recompute every score."""
    tasks = {}
    for task in TASKS:
        rows = b.splits(task)
        ordered = sum(rows, [])
        split = hashlib.sha256(b.dump(ordered).encode()).hexdigest()
        need(list(map(len, rows)) == [48, 12, 24] and len({r['prompt'] for r in ordered}) == 84, 'Wrong split')
        cases = [dict(prompt=r['prompt'], expected=r['completion'], predictions={name: {} for name in header['engines']})
                 for r in rows[2]]
        runs, summary = [], {}
        for name, version in header['engines'].items():
            group = []
            for seed in b.SEEDS:
                f = work / task / f'{name}-{seed}.json'
                record = read(f)
                need(all(record[k] == v for k, v in dict(baseSha256=BASE, datasetSha256=split, device=header['device'],
                      task=task, engine=name, version=version, seed=seed).items()), 'Mismatched run')
                if name == 'spyrm-torch':
                    need(record['accelerator'] == header['accelerator'], 'Mismatched accelerator')
                predictions = record['predictions']
                scores = b.score(predictions, task)
                need(scores == record['scores'], 'Unexpected score')
                for case, answer in zip(cases, predictions):
                    need(isinstance(answer, str) and len(answer) <= 256, 'Unexpected response')
                    case['predictions'][name][str(seed)] = answer
                elapsed = record['trainSeconds']
                need(math.isfinite(elapsed) and 0 < elapsed < 600, 'Invalid time')
                group.append(dict(engine=name, seed=seed, trainSeconds=elapsed, scores=scores))
            runs.extend(group)
            stats = {key: sum(r['scores'][key] for r in group) for key in group[0]['scores']}
            stats['medianTrainSeconds'] = statistics.median(r['trainSeconds'] for r in group)
            summary[name] = stats
        tasks[task] = dict(datasetSha256=split, summary=summary, runs=runs, cases=cases)
    return dict(header, tasks=tasks)


def verify(doc, header=HEADER):
    """Check the public inputs and totals directly against the fixture generator."""
    need({k: v for k, v in doc.items() if k != 'tasks'} == header and list(doc['tasks']) == TASKS, 'Wrong study')
    total = 0
    for task, study in doc['tasks'].items():
        train, valid, test = b.splits(task)
        need(hashlib.sha256(b.dump(train + valid + test).encode()).hexdigest() == study['datasetSha256'], 'Wrong split')
        need([(r['prompt'], r['completion']) for r in test] ==
             [(r['prompt'], r['expected']) for r in study['cases']], 'Wrong evaluation questions')
        need(len(study['runs']) == 6 and set(study['summary']) == set(header['engines']), 'Incomplete run table')
        for name in header['engines']:
            group = [r for r in study['runs'] if r['engine'] == name]
            need([r['seed'] for r in group] == b.SEEDS, 'Missing or repeated run')
            for run in group:
                answers = [r['predictions'][name][str(run['seed'])] for r in study['cases']]
                need(b.score(answers, task) == run['scores'], 'Wrong score')
                need(0 < run['trainSeconds'] < 600, 'Invalid training time')
                total += len(answers)
            stats = {k: sum(r['scores'][k] for r in group) for k in group[0]['scores']}
            stats['medianTrainSeconds'] = statistics.median(r['trainSeconds'] for r in group)
            need(stats == study['summary'][name], 'Wrong summary')
    need(total == 432, 'Incomplete study')
    return total


def differences(doc):
    """Resample 24 prompts with replacement, keeping the three paired seeds together."""
    verify(doc)
    for task, study in doc['tasks'].items():
        rng = random.Random(42)
        diffs = []
        for case in study['cases']:
            hits = {k: sum(case['predictions'][k][str(seed)].strip() == case['expected'].strip()
                           for seed in b.SEEDS) for k in ENGINES}
            diffs.append(hits['spyrm'] - hits['pythia'])
        draws = sorted(sum(rng.choices(diffs, k=24)) for _ in range(10000))
        print(task, 'percentage points, paired 95% interval',
              [round(100*x/72, 2) for x in [sum(diffs), draws[249], draws[9749]]])


if __name__ == '__main__':
    if len(sys.argv) == 1:
        evidence = read(ROOT / 'public/cpu-check.json')
        print('Rescored', verify(evidence), 'recorded predictions.')
        differences(evidence)
    elif len(sys.argv) == 2:
        evidence = collect(Path(sys.argv[1]))
        verify(evidence)
        # A local rerun must not inherit the measured machine's provenance.
        for key in ['date', 'pythiaCommit', 'pythiaArchiveSha256', 'pythiaBinarySha256']:
            del evidence[key]
        evidence['record'] = 'local replay'
        print(json.dumps(evidence, indent=2, allow_nan=False))
    else:
        raise SystemExit('Usage: python3 -B scripts/cpu_check.py [RUN_DIRECTORY]')
