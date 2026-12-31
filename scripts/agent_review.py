"""Create a private, offline blind comparison of an agent exam with its base.

The standard shareable report contains no answers. This optional path needs
a completed --keep-text exam. It never starts a model or updates weights.
SPDX-License-Identifier: MIT
"""
from pathlib import Path
import argparse
import json
import math
import subprocess

from crew_exam import (SCRIPTS, MEMBERS, MODEL, SOURCES, COUNTS, BUDGETS, PROSE, check, fingerprint,
                       pack, compare, summarize)


def assignment(keys, round_number=0):
    """One agent per question, balanced within task and independent of output."""
    keys = list(keys)
    check(0 <= round_number < len(MEMBERS), 'Choose a round from zero to five.')
    check(len(keys) == len(set(keys)), 'Repeated review question.')
    order = sorted(keys, key=lambda k: fingerprint(['spyrm-review-v1', k]))
    return {key: MEMBERS[(i + round_number) % len(MEMBERS)] for i, key in enumerate(order)}


def validate_slice(packet, refs, task, run, tag):
    keys = [r['key'] for r in refs]
    check(task in BUDGETS and packet['stamp'] == fingerprint([run, tag, keys]), 'Unrelated run.')
    rows = packet['cases']
    check(fingerprint(rows) == packet['digest'] and [r['key'] for r in rows] == keys,
          'Mismatched answers.')
    for row in rows:
        text = row.get('text')
        check(isinstance(text, str) and fingerprint(text) == row['hash'], 'Check --keep-text and answer digest.')
        check(type(row['tokens']) is int and row['capped'] is (row['tokens'] == BUDGETS[task]),
              'Invalid length or cutoff.')
    # Re-score the raw strings, including exact answers, labels and list
    # constraints. Target losses are recorded values, not new inference.
    answers = dict(predictions=[r['text'] for r in rows], tokens=[r['tokens'] for r in rows])
    losses = None
    if task in PROSE:
        check(all(type(r.get('targets')) is int and r['targets'] > 0 and
                  type(r.get('nll')) in (int, float) and math.isfinite(r['nll']) for r in rows),
              'Missing reference loss.')
        losses = [dict(nll=r['nll'], tokens=r['targets']) for r in rows]
    expected = compare(task, refs, answers, losses)
    check(fingerprint(expected) == fingerprint([{k:v for k,v in row.items() if k!='text'} for row in rows]),
          'Text score changed.')
    return rows


def private_deck(runtime, exam, round_number):
    def read(name):
        f = exam / name
        check(f.is_file() and not f.is_symlink(), 'Missing or linked exam file.')
        return json.loads(f.read_bytes())

    plan, report = read('plan.json'), read('report.json')
    run = fingerprint(plan)
    check(run == report['fingerprint'] and plan['keepText'] is True and plan['inputs'] == SOURCES and
          plan['cases'] == COUNTS and plan['limits'] == BUDGETS, 'Check source and exam plan.')
    names = ['Base', *MEMBERS]
    count = sum(COUNTS.values())
    check(plan['format'] == 1 and report['inputs'] == count and report['answers'] == count * len(names)
          and len({m['weights'] for m in plan['models']}) == len(names), 'Check model count and inputs.')
    check([r['name'] for r in plan['models']] == names and plan['models'][0]['weights'] == MODEL and
          [{k: v for k, v in r.items() if k != 'scores'} for r in report['runs']] == plan['models'],
          'The models differ from the exam plan.')
    groups = pack(runtime)
    blocks = []
    for task in BUDGETS:
        refs = groups[task]
        cases = {}
        for result in report['runs']:
            name = result['name']
            cases[name] = []
            for i in range(0, len(refs), 16):
                tag = f'{name}-{task}-{i:03d}'
                cases[name].extend(validate_slice(read(tag + '.json'), refs[i:i+16], task, run, tag))
            check(result['scores'][task] == summarize(task, cases[name], cases['Base']), 'Review changed.')
        if task not in PROSE:
            continue
        pairing = assignment((r['key'] for r in refs), round_number)
        for name in MEMBERS:
            block = []
            for i, ref in enumerate(refs):
                if pairing[ref['key']] == name:
                    block.append(dict(id=ref['key'], source='Dolly 15k' if task == 'writing' else 'OpenAssistant',
                                      task=task, edition='crew', seed=42, agent=name, prompt=ref['question'],
                                      outputs=[cases[who][i]['text'].strip() for who in ('Base', name)]))
            blocks.append(block)
    return dict(round=round_number, exam=run, groups=blocks)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--runtime', type=Path, default=Path('runtime'))
    p.add_argument('--exam', type=Path, required=True)
    output = p.add_mutually_exclusive_group(required=True)
    output.add_argument('--out', type=Path)
    output.add_argument('--verify-only', action='store_true', help='Recheck every cached answer without exporting.')
    p.add_argument('--round', type=int, choices=range(6), default=0)
    opts = p.parse_args()
    data = private_deck(opts.runtime, opts.exam, opts.round)
    if opts.verify_only:
        print('Checked', sum(COUNTS.values())*(len(MEMBERS)+1), 'recorded responses.', data['exam'])
        raise SystemExit(0)
    check(not opts.out.resolve().is_relative_to(SCRIPTS.parent/'public'), 'Use a private output directory.')
    subprocess.run(['node', str(SCRIPTS/'blind.mjs'), '--crew', str(opts.out.absolute())],
                   input=json.dumps(data, ensure_ascii=False).encode(), check=True)
