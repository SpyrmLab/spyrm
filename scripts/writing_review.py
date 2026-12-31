"""Private, offline review of complete 896-token studies. SPDX-License-Identifier: MIT"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess

from agent_review import assignment
from crew_exam import SCRIPTS, fingerprint
from field_benchmark import MEMBERS, MODEL, SEEDS, lesson_hash
from language_branch import SETTINGS, report
from notebook_data import require
from writing_study import TASK, TOKEN_RECORD, LIMIT, ENGINES, material

SOURCES = dict(dolly='Dolly 15k', oasst='OpenAssistant 1', oasst2='OpenAssistant 2', aya='Aya')


def read(path):
    return json.loads(path.read_bytes())


def validate_outputs(refs, cases, answers):
    result = []
    for ref, row, answer in zip(refs, cases, answers, strict=True):
        require(isinstance(answer, str) and ref['key'] == row['id'] and ref['lang'] == row['lang']
                and sha256(answer.strip().encode()).hexdigest() == row['hash'], 'Check answer order and digest.')
        result.append(answer.strip())
    return result


def pair(ref, seed, first, second, **attrs):
    return dict(id=ref['key'], source=SOURCES[ref['key'].split('-')[0]], lang=ref['lang'],
                task='writing', edition='notes', seed=seed, prompt=ref['question'],
                outputs=[first, second], **attrs)


def native_deck(refs, folder):
    study = read(folder/'writing-report.json')
    require(study['alignment'] == TOKEN_RECORD and study['base'] == MODEL
            and study['course'] == lesson_hash(TASK) and study['answers'] == 144)
    runs = {(r['engine'], r['seed']):r for r in study['runs']}
    require(len(runs) == len(study['runs']) == 6)
    groups = []
    for seed in SEEDS:
        sides = []
        for engine in ENGINES:
            run = runs[(engine, seed)]
            data = read(folder/TASK/f'{TASK}-{engine}-{seed}-answers.json')
            require(data['meta'] == dict(task=TASK, engine=engine, seed=seed, source=TASK,
                    limit=LIMIT, checkpoint=run['checkpoint'], lessons=study['course']))
            require(data['keys'] == [r['key'] for r in refs])
            sides.append(validate_outputs(refs, run['cases'], data['answers']))
        groups.append([pair(ref, seed, a, b) for ref, a, b in zip(refs, *sides, strict=True)])
    return dict(writing=fingerprint(study), groups=groups)


def branch_deck(refs, folder, number):
    plan = read(folder/'plan.json')
    study = read(folder/'report.json')
    run = fingerprint(plan)
    require(study['fingerprint'] == run and study['course'] == plan['course'] == lesson_hash(TASK))
    require(plan['keepDrafts'] and plan['settings'] == study['settings'] == SETTINGS and plan['limit'] == LIMIT)
    require([r['name'] for r in study['runs']] == list(MEMBERS))
    chosen = assignment([r['key'] for r in refs], number)
    groups = []
    for member in study['runs']:
        name = member['name']
        sides = []
        require(member['parent'] == next(m['weights'] for m in plan['models'] if m['name'] == name))
        for stage, weights in [('before',member['parent']), ('after',member['training']['weights'])]:
            cases = []
            for i in range(0,len(refs),6):
                tag = f'{name}-{stage}-{i:03d}'
                packet = read(folder/(tag+'.json'))
                expected = fingerprint([run,tag,weights,[r['key'] for r in refs[i:i+6]]])
                require(packet['id'] == expected and packet['digest'] == fingerprint(packet['cases']))
                cases.extend(packet['cases'])
            sides.append(validate_outputs(refs, cases, [r.get('text') for r in cases]))
            require(report(cases) == member[stage], 'Changed scores.')
        groups.append([pair(r, SETTINGS['seed'], a, b, agent=name)
                       for r, a, b in zip(refs,*sides,strict=True) if chosen[r['key']] == name])
    return dict(writing=run, round=number, groups=groups)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument('--paired', type=Path)
    mode.add_argument('--branches', type=Path)
    p.add_argument('--runtime', type=Path, default=Path('runtime'))
    p.add_argument('--out', type=Path, required=True)
    p.add_argument('--round', type=int, choices=range(6))
    args = p.parse_args()
    if args.paired and args.round is not None:
        p.error('Choose a round only for --branches.')
    require(not args.out.resolve().is_relative_to(SCRIPTS.parent/'public'), 'Use a private output directory.')
    rows = material(args.runtime)['test']
    deck = (native_deck(rows, args.paired) if args.paired else branch_deck(rows, args.branches, args.round or 0))
    subprocess.run(['node',str(SCRIPTS/'blind.mjs'),'--writing',str(args.out.absolute())],
                   input=json.dumps(deck, ensure_ascii=False).encode(),check=True)
