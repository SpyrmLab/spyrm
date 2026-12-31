"""Collect fresh seven-projection fits or check the stored outputs offline.
SPDX-License-Identifier: MIT
"""
import argparse
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path

import benchmark as b
import cpu_check as cpu

ROOT = Path(__file__).resolve().parents[1]
VERSIONS = {'spyrm': '0.29.0', 'pythia': '1.9.0'}
HEADER = dict(format=1, targets='all', baseSha256=cpu.BASE, versions=VERSIONS,
              device='cpu', seeds=b.SEEDS)
# This third run asks a separate question after seeing the cosine results.
RECIPES = {'spyrm': ('spyrm', False), 'pythia': ('pythia', False), 'spyrm-fixed': ('spyrm', True)}
FIELDS = ('scores', 'trainSeconds', 'predictions')


def dataset(task):
    return sha256(b.dump(sum(b.splits(task), [])).encode()).hexdigest()


def grid():
    return [(task, recipe, seed) for task in cpu.TASKS for recipe in RECIPES for seed in b.SEEDS]


def collect(work):
    """Copy only the held-out outputs and measurements, never adapters."""
    runs = []
    for task, recipe, seed in grid():
        engine, fixed = RECIPES[recipe]
        directory = work/'constant' if fixed else work
        prefix = 'spyrm-all-fixed' if fixed else engine+'-all'
        row = cpu.read(directory/task/f'{prefix}-{seed}.json')
        cpu.need(row.get('fixedLR', False) is fixed, 'Wrong learning rate schedule')
        for key, value in dict(seed=seed, task=task, engine=engine, version=VERSIONS[engine],
                               datasetSha256=dataset(task), baseSha256=cpu.BASE,
                               targets='all', device='cpu').items():
            cpu.need(row[key] == value, f'Unexpected {key}')
        runs.append(dict(task=task, recipe=recipe, seed=seed, **{k: row[k] for k in FIELDS}))
    report = dict(HEADER, datasets={task: dataset(task) for task in cpu.TASKS}, runs=runs)
    verify(report)
    return report


def verify(report):
    cpu.need({k: v for k, v in report.items() if k not in ('datasets', 'runs')} == HEADER,
             'Incorrect configuration')
    cpu.need(report['datasets'] == {task: dataset(task) for task in cpu.TASKS}, 'Dataset mismatch')
    rows = report['runs']
    cpu.need([(r['task'], r['recipe'], r['seed']) for r in rows] == grid(), 'Missing or repeated fit')
    counts = {task: dict.fromkeys(RECIPES, 0) for task in cpu.TASKS}
    for row in rows:
        cpu.need(set(row) == {'task', 'recipe', 'seed', *FIELDS}, 'Unexpected fields')
        guesses = row['predictions']
        cpu.need(isinstance(guesses, list) and all(isinstance(s, str) and len(s) <= 256 for s in guesses),
                 'Malformed predictions')
        scores = b.score(guesses, row['task'])
        cpu.need(row['scores'] == scores, 'Score mismatch')
        cpu.need(0 < row['trainSeconds'] < 600, 'Invalid timing')
        counts[row['task']][row['recipe']] += scores['exact']
    return counts


def compare(report, baseline, draws=10000):
    """Reuse only matched Langrad fits and the same whole-prompt bootstrap."""
    import three_way
    counts = verify(report)
    original = three_way.verify(baseline)
    cpu.need(report['baseSha256'] == baseline['baseSha256'] and
             all(baseline['engines'][k] == v for k, v in VERSIONS.items()), 'Runtime mismatch')
    rows = {(e['task'], e['recipe'], e['seed']): e for e in report['runs']}
    for task, values in counts.items():
        values['langrad'] = original['trained'][task]['langrad']
    intervals = {}
    for recipe in ['spyrm', 'spyrm-fixed']:
        candidate = deepcopy(baseline)
        for task, data in candidate['trained'].items():
            cpu.need(report['datasets'][task] == data['datasetSha256'], 'Data mismatch')
            for row in data['runs']:
                if row['engine'] == 'langrad':
                    continue
                key = recipe if row['engine'] == 'spyrm' else 'pythia'
                entry = rows[task, key, row['seed']]
                row.update(outputs=entry['predictions'], trainSeconds=entry['trainSeconds'],
                           scores=entry['scores'])
        intervals[recipe] = three_way.intervals(candidate, draws)
    totals = {key: sum(task[key] for task in counts.values()) for key in [*RECIPES, 'langrad']}
    return dict(baseline=original['trainedTotal'], all=totals, tasks=counts, pairedDifference95=intervals)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--collect', type=Path, help='Directory of separate seven-target runs')
    modes.add_argument('--compare', type=Path, help='Reuse the Langrad rows of a verified three-way report')
    parser.add_argument('--report', type=Path, default=ROOT/'docs/all-projections.json',
                        help='Seven-projection report to rescore')
    args = parser.parse_args()
    if args.collect:
        print(json.dumps(collect(args.collect), separators=(',', ':')))
    else:
        report = cpu.read(args.report)
        result = compare(report, cpu.read(args.compare)) if args.compare else verify(report)
        print(json.dumps(result, indent=2))
