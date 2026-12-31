"""Single-decoder comparison for writing and dialogue. SPDX-License-Identifier: MIT

Independent of the native CLI study. Re-use adapters from that study only
after their losses and PEFT conversion checks have been computed.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from field_benchmark import GENERATE, MODEL, SEEDS, call, chat, lesson_hash, lines, read_packs, save, sha
from field_predict import read_adapter
from field_scores import convert, grade

TASKS = ('writing', 'dialogue')


def digest(value):
    return hashlib.sha256(value.encode('utf8')).hexdigest()


def summarize(task, output, limit):
    answers = output['answers']
    counts = output['tokens']
    if not answers or len(counts) != len(answers) or any(
            not isinstance(s, str) or not s.strip() for s in answers) or any(
            type(n) is not int or not 0 < n <= limit for n in counts):
        raise ValueError('Incomplete prose comparison.')
    records = []
    for answer, length in zip(answers, counts, strict=True):
        item = grade(task, {}, answer)
        records.append(dict(output=digest(answer), capped=length == limit, tokens=length, **item))
    return dict(count=len(records), passed=sum(int(r['prose']) for r in records),
                capped=sum(int(r['capped']) for r in records),
                repetition=round(sum(r['repeat'] for r in records) / len(records), 7),
                completePass=sum(int(r['prose'] and not r['capped']) for r in records),
                cases=records)


def checked_output(args, rows, engine, seed, task):
    directory = args.work / task
    adapter, checkpoint = read_adapter(directory, task, engine, seed, args.extended)
    title = f'common-{args.device}-{args.limit}-{engine}-{seed}'
    cache = directory / (title + '.json')
    if engine == 'pythia':
        record = json.loads((directory / f'likelihood-pythia-{seed}.json').read_bytes())
        if (record['meta']['checkpoint'] != checkpoint or record['parity'] != [True] * 3
                or record['meta']['converter'] != sha(Path(__file__).with_name('field_scores.py'))):
            raise ValueError('First validate the PEFT conversion with field_scores.py.')
    meta = dict(checkpoint=checkpoint, engine=engine, seed=seed, task=task, device=args.device,
                limit=args.limit, lessons=lesson_hash(task, args.extended), decoder=sha(GENERATE),
                script=sha(Path(__file__)), keys=[r['key'] for r in rows])
    data = json.loads(cache.read_bytes()) if cache.exists() else dict(meta=meta, answers=[], tokens=[])
    if (data['meta'] != meta or len(data['answers']) != len(data['tokens'])
            or len(data['answers']) > len(rows)):
        raise ValueError('Incompatible cache. Use another work folder.')
    with TemporaryDirectory(dir=directory) as tmp:
        dest = Path(tmp)
        if engine == 'pythia':
            convert(adapter, dest, args.base)
            adapter = dest
        option = ['--adapter', adapter] if adapter else []
        while len(data['answers']) < len(rows):
            start = len(data['answers'])
            examples = rows[start:start+8]
            prompts = dest / f'{start}.jsonl'
            lines(prompts, [dict(prompt=chat(task, row['question'])) for row in examples])
            response = call([sys.executable, '-B', GENERATE, 'predict', '--base', args.base,
                             '--device', args.device, *option, '--max-tokens', args.limit,
                             '--prompts', prompts, '--prose'], directory / (title + '.log'))
            result = json.loads(response.strip().splitlines()[-1])
            if (result['kind'] != 'done' or result.get('trimmed') or
                    len(result['predictions']) != len(examples) or len(result['tokens']) != len(examples)):
                raise ValueError('Incomplete comparison batch.')
            data['answers'].extend(result['predictions'])
            data['tokens'].extend(result['tokens'])
            save(cache, data)
            print(task, engine, seed, len(data['answers']), '/', len(rows), flush=True)
    return dict(meta=meta, **summarize(task, data, args.limit))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--base', type=Path, required=True)
    parser.add_argument('--lessons', type=Path, required=True)
    parser.add_argument('--work', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--device', choices=['cpu', 'gpu'], default='cpu')
    parser.add_argument('--extended', action='store_true')
    parser.add_argument('--limit', type=int, choices=[256, 512, 768, 1024], default=256)
    args = parser.parse_args()
    os.umask(0o077)
    if sha(args.base / 'model.safetensors') != MODEL:
        raise ValueError('Unexpected base model.')
    data = read_packs(args.lessons, TASKS, args.extended)
    output = []
    for task in TASKS:
        rows = data['lessons'][task]['test']
        for seed in (0, *SEEDS):
            for engine in (('spyrm', 'pythia') if seed else ('base',)):
                report = checked_output(args, rows, engine, seed, task)
                output.append(report)
                print('Scored', task, engine, seed, report['passed'], report['capped'],
                      report['completePass'], flush=True)
    save(args.out, dict(format=1, model=MODEL, extended=args.extended,
                        method='common-mlx-prose', results=output))


if __name__ == '__main__':
    main()
