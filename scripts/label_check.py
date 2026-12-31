"""Audit the opt-in label constraint on disjoint in-scope and unrelated CLINC150 prompts."""
# SPDX-License-Identifier: MIT
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory

from transfer import ROOT, fixture, shared, b, need, read, langrad

REPORT = ROOT/'docs/label-results.json'


def cases():
    train, val, tests = fixture('travel')
    labels = sorted({row['completion'] for row in train})

    def key(prompt):
        return re.sub('[^a-z0-9]', '', prompt.lower())

    seen = {key(r['prompt']) for r in train+val+tests}
    groups = {'inScope': [], 'unrelated': []}
    for request, gold in read(ROOT/'datasets/travel.json')['test']:
        prompt = f'Request: {request}\nIntent:'
        if key(prompt) in seen:
            continue
        seen.add(key(prompt))
        group = groups['unrelated' if gold == 'oos' else 'inScope']
        if gold == 'oos' and len(group) >= 32:
            continue
        need(gold == 'oos' or ' '+gold in labels, 'Unexpected intent')
        group.append(dict(prompt=prompt, gold=gold))
    return train, val, labels, groups


def run(base, large):
    shared.check_base(base, 'setup-world.py' if large else 'setup-mlx.py')
    train, val, labels, groups = cases()
    with TemporaryDirectory() as root:
        d = Path(root)
        prompts = [{'prompt': q['prompt']} for rows in groups.values() for q in rows]
        for name, data in [('train', train), ('val', val), ('prompts', prompts)]:
            (d/name).write_text(b.dump(data), encoding='utf-8')
        (d/'labels.json').write_text(json.dumps(labels), encoding='utf-8')

        def command(action, *args):
            cmd = [sys.executable, '-B', ROOT/'scripts/generate.py', action, '--base', base,
                   '--device', 'gpu' if large else 'cpu', *args]
            result = shared.run(list(map(str, cmd)))
            return json.loads(result.splitlines()[-1])

        fit = command('train', '--train', d/'train', '--validation', d/'val', '--out', d/'fit',
                      '--layers', 24 if large else 30, '--epochs', 4, '--batch', 4, '--warmup', 4,
                      '--lr', .0002 if large else .0006, '--schedule', 'cosine', '--targets', 'all',
                      '--order', 'balanced', '--rank', 8, '--scale', 2, '--select', 'best', '--seed', 42)
        need(fit['steps'] == 48, 'Incomplete fit')
        output = {}
        for mode, extra in [('restricted', ['--labels', d/'labels.json']), ('raw', [])]:
            answers = command('predict', '--prompts', d/'prompts', '--adapter', d/'fit', '--max-tokens', 12, *extra)
            need(not answers['trimmed'], 'Unexpected truncation')
            output[mode] = answers['predictions']
            print(mode, len(output[mode]), file=sys.stderr, flush=True)
    return output


def reference(repo, base, large):
    shared.check_base(base, 'setup-world.py' if large else 'setup-mlx.py')
    groups = cases()[-1]
    prompts = [r['prompt'] for rows in groups.values() for r in rows]
    with TemporaryDirectory() as folder:
        return langrad(repo.resolve(), base.resolve(), None, Path(folder), large, prompts)


def check(data):
    train, val, labels, groups = cases()
    digest = sha256(b.dump(train+val+sum(groups.values(), [])).encode()).hexdigest()
    need(set(data) == {'fixture', 'smollm', 'qwen'} and data['fixture'] == digest, 'Fixture changed')
    summary = {}
    for key in ('smollm', 'qwen'):
        need(set(data[key]) == {'raw', 'restricted', 'langrad'}, 'Incomplete decoder comparison')
        summary[key] = {}
        for mode, guesses in data[key].items():
            rows = groups['inScope']
            need(isinstance(guesses, list) and len(guesses) == len(rows)+len(groups['unrelated']) and
                 all(isinstance(g, str) and len(g) <= 512 for g in guesses), 'Incomplete answers')
            need(mode != 'restricted' or all(g in labels for g in guesses), 'Output outside training labels')
            formatted = {s.strip() for s in labels}
            summary[key][mode] = dict(
                correct=sum(g.strip() == r['gold'] for g, r in zip(guesses, rows)), count=len(rows),
                invalid=sum(g.strip() not in formatted for g in guesses[:len(rows)]),
                unrelatedLabeled=sum(g.strip() in formatted for g in guesses[len(rows):]),
                unrelated=len(groups['unrelated']))
    return summary


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--smollm', type=Path)
    p.add_argument('--qwen', type=Path)
    p.add_argument('--langrad', type=Path, help='Pinned Langrad repository for the raw comparison')
    args = p.parse_args()
    if args.smollm and args.qwen and args.langrad:
        train, val, _, groups = cases()
        fingerprint = sha256(b.dump(train+val+sum(groups.values(), [])).encode()).hexdigest()
        data = dict(fixture=fingerprint, smollm=run(args.smollm.resolve(), False), qwen=run(args.qwen.resolve(), True))
        data["smollm"]["langrad"] = reference(args.langrad, args.smollm, False)
        data["qwen"]["langrad"] = reference(args.langrad, args.qwen, True)
        check(data)
        print(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    elif args.smollm or args.qwen or args.langrad:
        p.error('Supply a Langrad checkout and both model directories for a fresh run.')
    else:
        print(json.dumps(check(read(REPORT)), indent=2))
