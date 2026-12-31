"""Fresh CPU and GPU training comparison on established and held-out requests.
SPDX-License-Identifier: MIT
"""
import argparse
import json
import math
import random
import sys
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory

import benchmark as b
from cpu_check import BASE, TASKS, need, read
import three_way as shared

ROOT = Path(__file__).resolve().parents[1]
TRANSFER = ROOT / 'datasets/transfer-030.json'
PIN = 'd8ba0b5f358052892dfc969c245da90986e04ee42e79f0ca3e2e0ffc45565d87'
REPORT = ROOT / 'docs/transfer-results.json'


def fixture(task):
    need(sha256(TRANSFER.read_bytes()).hexdigest() == PIN, 'Unexpected transfer fixture')
    train, val, old = b.splits(task)
    new = read(TRANSFER)[task]
    need([len(part) for part in (train, val, old, new)] == [48, 12, 24, 24], 'Wrong split')
    need(len({r['prompt'] for r in train + val + old + new}) == 108, 'Duplicate prompt')
    return train, val, old + new


def stamp(task):
    return sha256(b.dump(sum(fixture(task), [])).encode()).hexdigest()


def store(work, task, engine, seed, seconds, outputs):
    data = dict(engine=engine, seed=seed, task=task, dataset=stamp(task),
                seconds=round(seconds, 3), outputs=outputs)
    with (work / f'{engine}-{task}-{seed}.json').open('x', encoding='utf-8') as f:
        json.dump(data, f)
    print(engine, task, seed, 'complete', file=sys.stderr, flush=True)


def langrad(repo, base, work, tmp, large=False, extra_prompts=None):
    """Use upstream training, validation, greedy decoding and model-specific EOS."""
    from tokenizers import Tokenizer
    tokenizer = Tokenizer.from_file(str(base / 'tokenizer.json'))
    eos = 151645 if large else 2
    need(tokenizer.token_to_id('<|im_end|>') == eos, 'Unexpected end token')
    size = 48 if extra_prompts is None else len(extra_prompts)
    src = shared.FIT.replace('test.len() == 24', f'test.len() == {size}')
    need(src != shared.FIT, 'Upstream fixture harness changed')
    if large:
        src = (src.replace('learning_rate: 0.0006', 'learning_rate: 0.0002')
               .replace('if id == 2 {', 'if id == 151645 {')
               .replace('let mut best =', 'eprintln!("GPU {}", trainer.use_gpu(64)?); let mut best ='))
        need('trainer.use_gpu' in src and '0.0002' in src and '151645' in src, 'GPU setup changed')
    name = 'spyrm_large' if large else 'spyrm_transfer'
    if extra_prompts is not None:
        name += '_labels'
    binary = shared.SEARCH['build'](repo, tmp, 'engine', name, src)

    def encode(s):
        return tokenizer.encode(s, add_special_tokens=False).ids

    def pair(r):
        prompt = encode(r['prompt'])
        return dict(tokens=prompt + encode(r['completion']) + [eos], answer_from=len(prompt))

    if extra_prompts is not None:
        train, val, _ = fixture('travel')
        encoded = list(map(encode, extra_prompts))
        need(all(len(prompt) <= 116 for prompt in encoded), 'Prompt exceeds cache')
        inputs = [list(map(pair, train)), list(map(pair, val)), encoded, 42]
        return json.loads(shared.run([binary, base], inputs))[0]

    for task in TASKS:
        train, val, questions = fixture(task)
        inputs = [list(map(pair, train)), list(map(pair, val)), [encode(q['prompt']) for q in questions]]
        need(all(len(prompt) <= 116 for prompt in inputs[2]), 'Prompt exceeds cache')
        for seed in b.SEEDS:
            outputs, seconds = json.loads(shared.run([binary, base], [*inputs, seed]))
            store(work, task, 'langrad-qwen' if large else 'langrad', seed, seconds, outputs)


def local_fit(engine, base, work, pythia=None):
    """Write labels only for training and validation. Decode both test sets together."""
    large = engine == 'structured-qwen'
    if engine == 'pythia':
        need(shared.run([pythia, '--version']).strip() == 'pythia 1.9.0', 'Wrong CLI version')
    for task in TASKS:
        train, val, questions = fixture(task)
        for seed in b.SEEDS:
            with TemporaryDirectory(dir=work) as temp:
                folder = Path(temp)
                for name, rows in [('train', train), ('validation', val), ('corpus.jsonl', train+val),
                                   ('questions', [{'prompt': r['prompt']} for r in questions])]:
                    (folder/name).write_text(b.dump(rows), encoding='utf-8')
                out, log = folder/'weights', folder/'training.log'
                common = ['--lr', 0.0002 if large else 0.0006, '--batch', 4, '--warmup', 4, '--seed', seed,
                          '--targets', 'all', '--out', out]
                if engine == 'pythia':
                    _, seconds = b.invoke([pythia, 'train', base, folder/'corpus.jsonl', '--cpu',
                                           '--lora', 8, '--alpha', 16, '--val', 0.2, '--wd', 0,
                                           '--seq', 48 if task == 'travel' else 24,
                                           '--steps', 48, '--eval-every', 12, *common], log)
                    replies = []
                    for item in questions:
                        prompt = item['prompt']
                        output, _ = b.invoke([pythia, 'generate', base, '--adapter', out, '--prompt', prompt,
                                              '--max', 12, '--temp', 0, '--repeat', 1, '--seed', seed, '--cpu'], log)
                        need(output.startswith(prompt), 'Unexpected Pythia output')
                        replies.append(output[len(prompt):])
                else:
                    cli = [sys.executable, '-B', ROOT/'scripts/generate.py']
                    device = ['--device', 'gpu' if large else 'cpu', '--base', base]
                    order = 'balanced' if engine in ('structured', 'structured-qwen') else 'shuffle'
                    raw, seconds = b.invoke([*cli, 'train', *device, '--train', folder/'train',
                                             '--validation', folder/'validation', '--epochs', 4,
                                             '--rank', 8, '--scale', 2, '--layers', 24 if large else 30, '--weight-decay', 0,
                                             '--schedule', 'cosine', '--select', 'best', '--order', order, *common], log)
                    fit = json.loads(raw.splitlines()[-1])
                    need(fit['kind'] == 'done' and fit['parameters'] == (4399104 if large else 2442240) and fit['steps'] == 48,
                         'Incorrect fit settings')
                    output, _ = b.invoke([*cli, 'predict', *device, '--adapter', out, '--prompts',
                                          folder/'questions', '--max-tokens', 12], log)
                    result = json.loads(output.splitlines()[-1])
                    need(result['kind'] == 'done' and not result['trimmed'], 'Invalid inference')
                    replies = result['predictions']
                store(work, task, engine, seed, seconds, replies)


ENGINES = ('shuffle', 'structured', 'pythia', 'langrad', 'structured-qwen', 'langrad-qwen')
PAIRS = [('structured', 'shuffle'), ('structured', 'pythia'), ('structured', 'langrad'),
         ('structured-qwen', 'langrad-qwen')]
HEADER = dict(format=1, spyrm='0.30.0', pythia='1.9.0', langrad='0.12.0',
              langradCommit=shared.SEARCH['LANGRAD'], seeds=b.SEEDS, targets='all',
              steps=48, batch=4, rank=8, scale=2, maxTokens=12, transferSha256=PIN,
              smollmCpuSha256=BASE, qwenGpuSha256=shared.BASE)


def grid():
    for task in TASKS:
        for engine in ENGINES:
            for seed in b.SEEDS:
                yield task, engine, seed


def collect(folder):
    runs = [read(folder/f'{engine}-{task}-{seed}.json') for task, engine, seed in grid()]
    data = dict(HEADER, runs=runs)
    verify(data)
    return data


def verify(data):
    """Recompute every hit. Seeds are replicates of one prompt, never new questions."""
    need({k: v for k, v in data.items() if k != 'runs'} == HEADER, 'Recipe changed')
    runs = data['runs']
    need(isinstance(runs, list) and len(runs) == len(list(grid())), 'Incomplete run grid')
    targets = {t: [row['completion'].strip() for row in fixture(t)[2]] for t in TASKS}
    stamps = {t: stamp(t) for t in TASKS}
    counts = {e: {t: [0]*48 for t in TASKS} for e in ENGINES}
    for row, (task, engine, seed) in zip(runs, grid()):
        need(set(row) == {'task', 'engine', 'seed', 'dataset', 'seconds', 'outputs'}, 'Unexpected fields')
        need((row['task'], row['engine'], row['seed'], row['dataset']) ==
             (task, engine, seed, stamps[task]), 'Out of order, repeated fit or data changed')
        need(type(row['seconds']) in (int, float) and math.isfinite(row['seconds']) and row['seconds'] > 0,
             'Invalid measurement')
        outputs = row['outputs']
        need(isinstance(outputs, list) and len(outputs) == 48 and
             all(isinstance(o, str) and len(o) <= 512 for o in outputs), 'Invalid outputs')
        for i, text in enumerate(outputs):
            counts[engine][task][i] += int(text.strip() == targets[task][i])
    return counts


def summary(data, draws=10000):
    need(draws >= 40 and draws % 40 == 0, 'Use a multiple of 40 for percentile intervals')
    counts = verify(data)
    results = {}
    for label, limits in [('original', slice(24)), ('transfer', slice(24, 48)), ('both', slice(48))]:
        scores, intervals = {}, {}
        for engine, task_counts in counts.items():
            totals = {task: sum(rows[limits]) for task, rows in task_counts.items()}
            scores[engine] = dict(totals, total=sum(totals.values()))
        for a, b_ in PAIRS:
            rng = random.Random(42)
            groups = []
            for task in TASKS:
                diffs = [x-y for x, y in zip(counts[a][task][limits], counts[b_][task][limits])]
                groups.extend(diffs[i:i+24] for i in range(0, len(diffs), 24))
            trials = sorted(sum(sum(rng.choices(group, k=len(group))) for group in groups)
                            for _ in range(draws))
            pts = [sum(map(sum, groups)), trials[draws//40-1], trials[39*draws//40-1]]
            intervals[a+' vs '+b_] = [round(x*100/(24*len(groups)*len(b.SEEDS)), 2) for x in pts]
        results[label] = dict(scores=scores, difference95=intervals)
    return results


def browser_data(data):
    """Only ship prompts, expected answers and public replies to the results page."""
    verify(data)
    runs = {(r['task'], r['engine'], r['seed']): r['outputs'] for r in data['runs']}
    cases = []
    for task in TASKS:
        for i, row in enumerate(fixture(task)[2]):
            predictions = {e: [runs[task, e, seed][i] for seed in b.SEEDS] for e in ENGINES}
            cases.append(dict(task=task, split='original' if i < 24 else 'transfer',
                              prompt=row['prompt'], expected=row['completion'].strip(), predictions=predictions))
    return dict(format=1, seeds=b.SEEDS, cases=cases)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('operation', choices=['check', 'collect', 'browser', *ENGINES])
    parser.add_argument('--work', type=Path)
    parser.add_argument('--base', type=Path)
    parser.add_argument('--tool', type=Path, help='Langrad checkout or Pythia binary')
    parser.add_argument('--report', type=Path, default=REPORT)
    args = parser.parse_args()
    if args.operation == 'browser':
        print(json.dumps(browser_data(read(args.report)), ensure_ascii=False, separators=(',', ':')))
        return
    if args.operation == 'check':
        print(json.dumps(summary(read(args.report)), indent=2))
        return
    if not args.work:
        parser.error('Supply --work with a private scratch directory.')
    work = args.work.resolve()
    if args.operation == 'collect':
        print(json.dumps(collect(work), ensure_ascii=False, separators=(',', ':')))
        return
    ref = args.operation.startswith('langrad')
    if not args.base or ((ref or args.operation == 'pythia') and not args.tool):
        parser.error('Supply --base and the reference --tool for third-party runs.')
    work.mkdir(exist_ok=True, parents=True)
    base = args.base.resolve(strict=True)
    large = args.operation.endswith('-qwen')
    shared.check_base(base, 'setup-world.py' if large else 'setup-mlx.py')
    need(not any(work.glob(args.operation+'-tickets-*.json')), 'Use a fresh directory for this engine.')
    if ref:
        with TemporaryDirectory(dir=work) as temp:
            langrad(args.tool.resolve(strict=True), base, work, Path(temp), large)
    else:
        local_fit(args.operation, base, work, args.tool.resolve(strict=True) if args.tool else None)


if __name__ == '__main__':
    main()
