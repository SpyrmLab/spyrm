"""An independent CPU math study with two response formats. SPDX-License-Identifier: MIT"""
import argparse
import json
import os
import random
from pathlib import Path
from types import SimpleNamespace

from field_benchmark import MODEL, SEEDS, chat, fit, lesson_hash, prepare, save, sha
from field_predict import native, read_adapter
from field_scores import REV, difference, grade, summarize
from step_data import FINAL, FINGERPRINTS, blind, checksum, courses, jsonl, require, targets

LIMIT = 384
FORMATS = ('words', 'equations')
ENGINES = ('spyrm', 'pythia')


def arm(label):
    return 'math' if label == 'short' else 'math-' + label


def material(args, bank, label):
    topic = arm(label)
    directory = args.work/label
    directory.mkdir(exist_ok=True, parents=True)
    parts = {k: targets(bank[name], label) for k, name in [('train', 'additional'), ('validation', 'extra_validation')]}
    for index, rows in enumerate(parts.values()):
        records = [dict(prompt=chat('math', r['question']), completion=r['answer']) for r in rows]
        require(checksum(jsonl(records)) == FINGERPRINTS[label][index])
    prepare(args.base, args.pythia, directory, topic, parts)
    print('Matched tokens and masks', label, len(parts['train']), len(parts['validation']), flush=True)
    return parts


def model(args, label, engine, seed):
    # Reuse the first-rotation Transfer adapters as a control. They were
    # trained on different problem sets and with different updates.
    directory = args.transfer/'math' if label == 'short' else args.work/label
    source = arm('words' if label == 'frozen' else label)
    extended = label == 'short'
    path, checkpoint = read_adapter(directory, source, engine, seed, extended)
    return directory, source, extended, path, checkpoint


def predict(args, rows, label, engine, seed):
    work = args.work/label
    work.mkdir(exist_ok=True, parents=True)
    _, source, extended, path, checkpoint = model(args, label, engine, seed)
    options = ['--adapter', path] if path else []
    opts = SimpleNamespace(base=args.base, pythia=args.pythia, extended=extended)
    native(opts, work, 'math', source, engine, seed, options, checkpoint, LIMIT,
           [chat('math', r['question']) for r in rows], [r['key'] for r in rows])


def score(args, rows, label, engine, seed):
    directory, source, extended, path, checkpoint = model(args, label, engine, seed)
    data = json.loads((args.work/label/f'math-{engine}-{seed}-answers.json').read_bytes())
    expected = dict(task='math', engine=engine, seed=seed, source=source, limit=LIMIT, checkpoint=checkpoint,
                    lessons=lesson_hash(source, extended))
    require(data['meta'] == expected and data['keys'] == [r['key'] for r in rows])
    results = [dict(id=row['key'], hash=checksum(answer.encode()), **grade('math', row, answer))
               for row, answer in zip(rows, data['answers'], strict=True)]
    output = dict(task='math', label=label, engine=engine, seed=seed, checkpoint=checkpoint, limit=LIMIT,
                  summary=summarize('math', results, data['keys']), cases=results)
    if path:
        record = json.loads((directory/f'{engine}-{seed}.json').read_bytes())
        meta = record['meta']
        require(meta['train'] == sha(directory/'train.jsonl') and meta['validation'] == sha(directory/'validation.jsonl'))
        require(record['selectedStep'] == meta['steps'] if not extended else record['selectedStep'] in (64, 128))
        require(meta['steps'] == (128 if extended else 512))
        return output, record
    return output, None


def gap(results, engine, candidate, reference):
    sides = {}
    for label in [candidate, reference]:
        runs = [r for r in results if r['engine'] == engine and r['label'] == label]
        require({r['seed'] for r in runs} == set(SEEDS) and len(runs) == len(SEEDS))
        by_key = {}
        for run in runs:
            for case in run['cases']:
                by_key.setdefault(case['id'], []).append(int(case['number']))
        require(len(by_key) == 128 and all(len(v) == len(SEEDS) for v in by_key.values()))
        sides[label] = by_key
    left, right = sides[candidate], sides[reference]
    require(set(left) == set(right))
    deltas = [(sum(v) - sum(right[key]))/len(SEEDS) for key, v in left.items()]
    n = len(deltas)
    rng = random.Random(23)
    samples = sorted(sum(rng.choices(deltas, k=n))/n for _ in range(5000))
    return dict(engine=engine, candidate=candidate, reference=reference, metric='number', n=n,
                delta=round(sum(deltas)/n, 7), low=round(samples[125], 7), high=round(samples[4875], 7))


def report(args, rows):
    results, training, effects = [], [], []
    for label in ('frozen', 'short', *FORMATS):
        runs = []
        for seed in ([0] if label == 'frozen' else SEEDS):
            for engine in ENGINES:
                output, record = score(args, rows, label, engine, seed)
                runs.append(output)
                if record:
                    training.append(record)
        results.extend(runs)
        if label == 'frozen':
            require(runs[0]['cases'] == runs[1]['cases'], 'The frozen decoders differ. Inspect both records.')
            continue
        for metric in ('number', 'exact'):
            effects.append(dict(label=label, **difference(runs, 'math', metric)))
    # Preserve complete prompt pairs and both seeds for every contrast.
    within = []
    for engine in ENGINES:
        for candidate, reference in [('words', 'short'), ('equations', 'short'), ('equations', 'words')]:
            within.append(gap(results, engine, candidate, reference))
    require(len(training) == 12 and len(results) == 14 and len(rows) == 128)
    return dict(format=1, pythia=REV, model=MODEL, test=FINAL, questions=128, seeds=SEEDS,
                examples=FINGERPRINTS, training=training, results=results, differences=effects, within=within)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['align', 'fit', 'predict', 'report'])
    parser.add_argument('--base', type=Path, default=Path('runtime/qwen2.5'))
    parser.add_argument('--runtime', type=Path, default=Path('runtime'))
    parser.add_argument('--raw', type=Path, default=Path('runtime/field-inputs'))
    parser.add_argument('--pythia', type=Path, default=Path('pythia'))
    parser.add_argument('--transfer', type=Path, required=True)
    parser.add_argument('--work', type=Path, required=True)
    parser.add_argument('--label', choices=['short', 'frozen', *FORMATS], required=False)
    parser.add_argument('--engine', choices=ENGINES)
    parser.add_argument('--seed', type=int, choices=[0, *SEEDS])
    parser.add_argument('--out', type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    args.extended = False
    require(sha(args.base/'model.safetensors') == MODEL, 'Check the frozen model.')
    bank = courses(args.runtime, args.raw, args.base)
    if args.command in ('align', 'fit'):
        labels = [args.label] if args.label else FORMATS
        for label in labels:
            require(label in FORMATS)
            data = material(args, bank, label)
            if args.command == 'fit':
                require(args.engine and args.seed in SEEDS, 'Specify --engine and --seed.')
                fit(args, args.work/label, arm(label), data, args.engine, args.seed)
        return
    test = blind(bank, args.raw)
    if args.command == 'predict':
        require(args.label and args.engine and args.seed is not None and (args.seed == 0) == (args.label == 'frozen'))
        predict(args, test, args.label, args.engine, args.seed)
        return
    require(args.out is not None, 'Supply --out.')
    data = report(args, test)
    save(args.out, data)
    for row in data['results']:
        print(row['label'], row['seed'], row['engine'], row['summary'])


if __name__ == '__main__':
    main()
