"""Separate, prompt-only Studio study on requests with multiple constraints. SPDX-License-Identifier: MIT"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import random
import re

from world_data import INSTRUCTION, RAW
from field_library import HELD_RULES
from field_scores import constraint

ARMS = ('direct', 'guided', 'final')


def digest(b):
    return hashlib.sha256(b).hexdigest()


def require(ok):
    if not ok:
        raise ValueError('Check the source, prompt split, code revision and complete answer cache.')


def split(source, prior):
    require(not source.is_symlink() and source.stat().st_size == RAW['ifeval'][1])
    raw = source.read_bytes()
    require(digest(raw) == RAW['ifeval'][2])
    rows = [json.loads(line) for line in raw.splitlines()]
    old = set(INSTRUCTION) | set(HELD_RULES)
    known = [r for r in rows if r['key'] in old]
    types = {c for r in known for c in r['instruction_id_list']}
    extra = [r for r in rows if r['key'] not in old and len(r['instruction_id_list']) > 1
             and set(r['instruction_id_list']) <= types]
    require(len(known) == 48 and len(extra) == 67 and len(types) == 15)
    require(len({r['key'] for r in known + extra}) == len({r['prompt'].strip() for r in known + extra}) == 115)
    return known if prior else extra


def packet(rows):
    return json.dumps([dict(key=r['key'], prompt=r['prompt']) for r in rows],
                      ensure_ascii=False, separators=(',', ':')).encode('utf-8')


def score(rule, data, text):
    # The earlier diagnostic contained only the P.P.S variant.
    if rule == 'detectable_content:postscript' and data['postscript_marker'] == 'P.S.':
        return bool(re.search(r'(?im)^\s*P\.\s*S\.', text.strip()))
    return bool(constraint(rule, data, text))


def contrast(marks, start, end):
    # Resample complete requests, never individual constraints.
    deltas = [int(m[end]['all']) - int(m[start]['all']) for m in marks]
    rng = random.Random(43192)
    draws = sorted(sum(rng.choices(deltas, k=len(deltas))) / len(deltas) for _ in range(5000))
    return dict(before=start, after=end, gained=deltas.count(1), lost=deltas.count(-1),
                difference=sum(deltas)/len(deltas), low=draws[124], high=draws[4874])


def mark(rows, work):
    marks = []
    setup = json.loads((work/'setup.json').read_bytes())
    require(setup['split'] == digest(packet(rows)) and setup['limit'] == 768 and setup['mode'] == 'echo')
    require(setup['format'] == 1 and setup['seed'] == 42 and setup['task'] == 'brief'
            and setup['outputLanguage'] == 'auto' and re.fullmatch('[0-9a-f]{64}', setup['model']))
    code = Path(__file__).resolve().parents[1]
    sources = ('scripts/brief-study.mjs', 'scripts/brief_exam.py', 'compose.mjs', 'engine/draft.mjs',
               'engine/brief-planner.mjs', 'engine/format-checks.mjs', 'engine/shorten.mjs',
               'engine/line-edit.mjs', 'engine/output-language.mjs', 'engine/calculation.mjs', 'scripts/field_scores.py')
    require(setup['sources'] == {name: digest((code/name).read_bytes()) for name in sources})
    experiment = digest((work/'setup.json').read_bytes())
    for task in rows:
        reply = json.loads((work/(str(task['key'])+'.json')).read_bytes())
        require(reply['key'] == task['key'] and reply['prompt'] == digest(task['prompt'].encode()))
        require(reply['experiment'] == experiment)
        require(len(task['instruction_id_list']) > 0)
        require(type(reply['accepted']) is bool and type(reply['rules']) is int and 0 <= reply['rules'] <= 14)
        require(reply['final'] == (reply['revision'] if reply['accepted'] else reply['guided']))
        require(type(reply['plannerFailed']) is bool and isinstance(reply['types'], list)
                and len(reply['types']) == reply['rules'])
        require(not reply['accepted'] or (reply['revision'] and not reply['revision']['clipped']))
        require(not reply['plannerFailed'] or not reply['rules'])
        if not reply['rules']:
            require(not reply['accepted'] and reply['revision'] is None)
            require(reply['direct'] == reply['guided'] == reply['final'])
        metrics = dict(key=task['key'], rules=reply['rules'], accepted=reply['accepted'],
                       attempted=bool(reply['revision']), plannerFailed=reply['plannerFailed'])
        for k in ARMS:
            answer = reply[k]
            raw, clipped = answer['text'], answer['clipped']
            require(isinstance(raw, str) and raw.strip() and type(clipped) is bool)
            tests = [score(rule, params, raw) for rule, params in zip(task['instruction_id_list'], task['kwargs'], strict=True)]
            metrics[k] = dict(digest=digest(raw.encode()), passed=sum(tests), checks=len(tests), clipped=clipped,
                              all=all(tests) and not clipped)
        marks.append(metrics)
    count = lambda key: sum(bool(m[key]) for m in marks)
    totals = {k: {attr: sum(m[k][attr] for m in marks) for attr in ('passed', 'checks', 'all', 'clipped')} for k in ARMS}
    return dict(setup=setup, total=len(marks), proposed=count('rules'), accepted=count('accepted'),
                attempted=count('attempted'), errors=count('plannerFailed'), totals=totals,
                effects=[contrast(marks, k, 'final') for k in ['direct', 'guided']], rows=marks)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['prepare', 'score'])
    parser.add_argument('--input', type=Path, default=Path('runtime/field-inputs/ifeval'))
    parser.add_argument('--prior', action='store_true', help='Use the earlier 48 diagnostics in a separate directory.')
    parser.add_argument('--work', type=Path, required=True)
    args = parser.parse_args()
    os.umask(0o077)
    examples = split(args.input, args.prior)
    body = packet(examples)
    prompts = args.work/'prompts.json'
    if args.command == 'prepare':
        args.work.mkdir(parents=True, exist_ok=True)
        with prompts.open('xb') as stream:
            stream.write(body)
        print(len(examples), digest(body))
    else:
        require(prompts.read_bytes() == body)
        report = mark(examples, args.work)
        with (args.work/'report.json').open('x') as stream:
            json.dump(report, stream, allow_nan=False)
        del report['rows'], report['setup']
        print(json.dumps(report, indent=2))
