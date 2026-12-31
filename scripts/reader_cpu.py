"""Evaluate a local GGUF or compare Qwen document prompts with two CPU runtimes.
SPDX-License-Identifier: MIT
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from reader_lesson import LANGS, FILES, read, keys

BASE = 'fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe'
HERE = Path(__file__).resolve().parent


def digest(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()


def fingerprint(path):
    with path.open('rb') as fp:
        return hashlib.file_digest(fp, 'sha256').hexdigest()


def groups(rows):
    """Hold out new generation questions and avoid articles in the four earlier slices."""
    result, choices = {}, {}
    seen = set()
    for name, lang in LANGS.items():
        subset = [r for r in rows if r['id'].split('-')[0] == name]
        articles = {digest(r['context']): r['context'] for r in subset}
        pool = [r for r in subset if int(digest(r['context'])[:8], 16) % 3 != 0]
        pool.sort(key=lambda r: digest('Spyrm27/' + r['question']))
        for row in pool[:112]:
            seen.update(keys(row))
        choices[lang] = pool[112:]
        result[lang] = {'paragraphs': articles, 'questions': []}
    for lang, candidates in choices.items():
        questions = result[lang]['questions']
        for row in candidates:
            if seen.intersection(keys(row)):
                continue
            answers = sorted({a for a in row['answers']['text'] if a and a in row['context']})
            if not answers:
                raise ValueError('No annotated span.')
            seen.update(keys(row))
            questions.append(dict(question=row['question'], source=digest(row['context']), answers=answers))
            if len(questions) == 24:
                break
        if len(questions) != 24:
            raise ValueError('Insufficient articles for the CPU slice.')
    return result


def bridge(action, data):
    command = ['node', str(HERE / 'reader_cpu.mjs'), action]
    run = subprocess.run(command, input=json.dumps(data).encode(), stdout=subprocess.PIPE, check=True)
    return json.loads(run.stdout)


def trial(a, temp):
    if fingerprint(a.base / 'model.safetensors') != BASE:
        raise ValueError('Use the pinned Qwen2.5 0.5B Instruct weights.')
    version = subprocess.check_output([a.pythia, '--version'], text=True).strip()
    if version != 'pythia 1.6.0':
        raise ValueError('Use the Pythia 1.6.0 CLI.')
    cases = bridge('prepare', groups(read(a.data, 'validation')))
    prompts = [r['prompt'] for r in cases if r['prompt']]
    inputs = temp / 'inputs.jsonl'
    inputs.write_text(''.join(json.dumps({'prompt': p})+'\n' for p in prompts), encoding='utf-8')
    print(f'{len(prompts)} of {len(cases)} have a passage.', file=sys.stderr, flush=True)
    outputs = {}
    for runtime in ['pythia', 'spyrm', 'reader']:
        if runtime == 'reader' and not a.adapter:
            continue
        if runtime == 'pythia':
            values = []
            for i, prompt in enumerate(prompts):
                command = [a.pythia, 'generate', a.base, '--prompt', prompt, '--cpu', '--temp', '0',
                           '--repeat', '1', '--max', '128', '--seed', '42']
                job = subprocess.run(command, capture_output=True, timeout=240, cwd=temp)
                text = job.stdout.decode('utf-8')
                if job.returncode or not text.startswith(prompt):
                    raise RuntimeError(f'Unexpected Pythia output at position {i+1}.')
                values.append(text[len(prompt):])
                print('Pythia', i+1, '/', len(prompts), file=sys.stderr, flush=True)
        else:
            command = [sys.executable, '-B', HERE / 'generate.py', 'predict', '--device', 'cpu',
                       '--base', a.base, '--prompts', inputs, '--max-tokens', '128']
            if runtime == 'reader':
                command += ['--adapter', a.adapter]
            job = subprocess.run(command, stdout=subprocess.PIPE, check=True, cwd=temp, timeout=1800)
            values = json.loads(job.stdout.strip().splitlines()[-1])['predictions']
        if len(values) != len(prompts):
            raise ValueError('Incomplete prediction batch.')
        replies = iter(values)
        outputs[runtime] = [next(replies) if row['prompt'] else '' for row in cases]
        print(runtime, 'complete', file=sys.stderr, flush=True)
    records = bridge('score', dict(cases=cases, outputs=outputs))
    return dict(dataset=FILES['validation'][1], base=BASE, pythiaVersion=version,
                pythiaBinary=fingerprint(a.pythia), adapter=fingerprint(a.adapter/'adapters.safetensors')
                if a.adapter else None, records=records)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data', type=Path, required=True, help='Directory with tydi-validation.parquet')
    parser.add_argument('--instructor', type=Path, help='Separate local teacher GGUF check via llama-completion')
    parser.add_argument('--base', type=Path)
    parser.add_argument('--pythia', type=Path, help='Path to the verified Pythia CLI')
    parser.add_argument('--adapter', type=Path, help='Optional paired reader')
    parser.add_argument('--gguf', type=Path, help='Run the catalog check with this local GGUF and Chrome WebGPU')
    args = parser.parse_args()
    if args.gguf:
        if args.pythia or args.base or args.adapter or args.instructor:
            parser.error('Run the browser check in a separate invocation.')
        cases = bridge('prepare', groups(read(args.data, 'validation')))
        run = subprocess.run(['node', str(HERE/'reader_cpu.mjs'), 'browser', str(args.gguf.resolve(strict=True))],
                             input=json.dumps(cases).encode(), check=True, stdout=subprocess.PIPE)
        print(run.stdout.decode().strip())
        return
    if args.instructor:
        if args.pythia or args.base or args.adapter:
            parser.error('Run the instructor in a separate invocation.')
        model = args.instructor.resolve(strict=True)
        os.environ['SPYRM_TEACHER'] = str(model)
        cases = bridge('prepare', groups(read(args.data, 'validation')))
        report = dict(dataset=FILES['validation'][1], instructor=fingerprint(model),
                      records=bridge('instructor', cases))
        print(json.dumps(report, indent=2))
        return
    if not args.pythia or not args.base:
        parser.error('Use both --pythia and --base for the CPU comparison.')
    for name in ('base', 'pythia', 'adapter', 'data'):
        if getattr(args, name):
            setattr(args, name, getattr(args, name).resolve(strict=True))
    os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1')
    with TemporaryDirectory(prefix='spyrm-cpu-reader-') as work:
        print(json.dumps(trial(args, Path(work)), indent=2))


if __name__ == '__main__':
    main()
