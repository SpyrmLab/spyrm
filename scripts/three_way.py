"""Compare three CPU runtimes on fixed data, or rescore the saved predictions.
SPDX-License-Identifier: MIT
"""
import argparse
from hashlib import sha256
import json
import os
import random
from pathlib import Path
import re
import runpy
import subprocess
import sys
from tempfile import TemporaryDirectory

import benchmark as b
import cpu_check as cpu
from generate import digest

HERE = Path(__file__).resolve().parent
TRAVEL = runpy.run_path(str(HERE/'langrad-travel.py'))
SEARCH = TRAVEL['SEARCH']
VERSIONS = {'spyrm': '0.29.0', 'pythia': '1.9.0', 'langrad': '0.12.0'}
BASE = 'fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe'
HEADER = dict(format=1, engines=VERSIONS, device='cpu', seeds=b.SEEDS, baseSha256=cpu.BASE,
              langradCommit=SEARCH['LANGRAD'])

# Adapter around the pinned reference CPU trainer. The Rust side receives only
# training and validation labels. Before decoding test prompts, restore the
# adapter with the lowest validation loss. All model math is upstream.
FIT = r"""
use engine::{Model, KvCache, Sampler, SamplerConfig, Tokenizer,
             adapter::{Adapter, Shape}, train::{Example, Settings, Trainer, schedule}};
use std::{path::PathBuf, time::Instant};

fn main() -> anyhow::Result<()> {
    let base = PathBuf::from(std::env::args().nth(1).unwrap());
    let (train, valid, test, seed): (Vec<Example>, Vec<Example>, Vec<Vec<u32>>, u64) =
        serde_json::from_reader(std::io::stdin().lock())?;
    anyhow::ensure!(train.len() == 48 && valid.len() == 12 && test.len() == 24);
    let start = Instant::now();
    let mut trainer = Trainer::new(Model::load(&base)?, Settings {
        shape: Shape {rank: 8, alpha: 16.}, seed, learning_rate: 0.0006,
        weight_decay: 0., max_grad_norm: 1., inputs: String::new()
    })?;
    let mut best = f32::INFINITY;
    let mut selected = vec![];
    for batch in schedule(train.len(), 4, 4, seed) {
        let rows: Vec<_> = batch.iter().map(|&i| train[i].clone()).collect();
        let step = trainer.step(&rows, &[])?;
        if step.number % 12 == 0 {
            let loss = trainer.losses(&valid)?.iter().sum::<f32>() / valid.len() as f32;
            anyhow::ensure!(loss.is_finite(), "invalid validation loss");
            eprintln!("update {} validation {:.3} elapsed {:.2}s", step.number, loss,
                      start.elapsed().as_secs_f64());
            if loss < best {
                selected = trainer.adapter().to_bytes()?;
                best = loss;
            }
        }
    }
    anyhow::ensure!(trainer.steps_done() == 48);
    let elapsed = start.elapsed().as_secs_f64();
    let mut model = trainer.model;
    model.adapter = Some(Adapter::from_bytes(&selected, &model.config)?);
    let tokenizer = Tokenizer::load(&base.join("tokenizer.json"))?;
    let mut outputs = vec![];
    for prompt in test {
        let mut cache = KvCache::new(&model.config, 128)?;
        let mut sampler = Sampler::new(SamplerConfig {temperature: 0., top_k: 1, top_p: 1., seed});
        let mut ids = vec![];
        for _ in 0..12 {
            let input = if ids.is_empty() { &prompt[..] } else { &ids[ids.len()-1..] };
            let id = sampler.pick(&model.forward(input, &mut cache)?);
            if id == 2 { break; }  // SmolLM2's end-of-turn token.
            ids.push(id);
        }
        outputs.push(tokenizer.decode(&ids));
    }
    serde_json::to_writer(std::io::stdout().lock(), &(outputs, elapsed))?;
    Ok(())
}
"""


def run(command, payload=None):
    data = None if payload is None else json.dumps(payload).encode()
    return subprocess.run(command, input=data, stdout=subprocess.PIPE, check=True,
                          timeout=1200).stdout.decode('utf-8')


def check_base(base, manifest):
    files = runpy.run_path(str(HERE/manifest))['FILES']
    for name, (_, fingerprint) in files.items():
        cpu.need(digest(base/name) == fingerprint, 'Wrong checkpoint file ' + name)


def fit_langrad(repo, base, output, tmp):
    from tokenizers import Tokenizer
    check_base(base, 'setup-mlx.py')
    tokenizer = Tokenizer.from_file(str(base/'tokenizer.json'))
    cpu.need(tokenizer.token_to_id('<|im_end|>') == 2, 'Wrong end token')
    binary = SEARCH['build'](repo, tmp, 'engine', 'spyrm_fit', FIT)

    def encode(text):
        return tokenizer.encode(text, add_special_tokens=False).ids

    def pair(row):
        prefix = encode(row['prompt'])
        return dict(tokens=prefix + encode(row['completion']) + [2], answer_from=len(prefix))

    for task in ('tickets', 'travel', 'notice'):
        folder = output / task
        fingerprint = b.prepare(folder, task)
        train, val, test = b.splits(task)
        inputs = [list(map(pair, train)), list(map(pair, val)), [encode(q['prompt']) for q in test]]
        for seed in b.SEEDS:
            path = folder / f'langrad-{seed}.json'
            cpu.need(not path.exists(), 'Use a clean training directory.')
            guesses, seconds = json.loads(run([binary, base], [*inputs, seed]))
            record = dict(engine='langrad', device='cpu', seed=seed, task=task,
                          version=VERSIONS['langrad'], datasetSha256=fingerprint, baseSha256=cpu.BASE,
                          predictions=guesses, scores=b.score(guesses, task), trainSeconds=round(seconds, 3))
            with path.open('x', encoding='utf-8') as out:
                json.dump(record, out)
            print(task, seed, record['scores'], file=sys.stderr, flush=True)


def questions():
    """Frozen English reference tasks and paired EN / ID checks."""
    train, _, travel = b.splits('travel')
    labels = sorted({r['completion'].strip() for r in train})
    system = 'Return only the exact matching intent label from this list: ' + ', '.join(labels) + '.'
    for row in travel:
        yield 'travel', system, row['prompt'], row['completion'].strip()
    system = ('Route to access, billing, delivery or returns. Respond only with the desk in '
              'lowercase, a space, a vertical bar, a space and the exact customer name.')
    for row in b.splits('tickets')[2]:
        yield 'tickets', system, row['prompt'], row['completion'].strip()

    inventory = [(14, 6, 5), (35, 8, 14), (26, 3, 12), (82, 15, 9), (51, 13, 18), (63, 24, 7),
                 (23, 9, 6), (48, 12, 22), (27, 7, 19), (72, 31, 13), (61, 15, 23), (52, 6, 30)]
    for stock, sold, new in inventory:
        expected = str(stock - sold + new)
        yield 'arithmetic-en', 'Give only the final number in digits.', (
            f'A shop has {stock} pens, sells {sold} and gets {new} more. How many pens are left?'), expected
        yield 'arithmetic-id', 'Tulis angka hasil akhir saja.', (
            f'Sebuah toko punya {stock} pulpen, menjual {sold} lalu menerima {new} lagi. '
            'Berapa pulpen yang tersisa?'), expected

    for i, name in enumerate(('Awan', 'Elang', 'Pandan', 'Laut', 'Batu', 'Merak',
                              'Pagi', 'Bukit', 'Danau', 'Hutan', 'Biru', 'Langit')):
        gate, distractor = str(10 + (7*i) % 31), str(51 + (3*i) % 23)
        for absent in [False, True]:
            target = 'UNKNOWN' if absent else gate
            route = 'Kaca' if absent else name
            rows = [f'{route} = {gate}', f'Daun = {distractor}']
            board = ', '.join(reversed(rows) if i % 3 == 0 else rows)
            task = 'missing' if absent else 'evidence'
            if i % 2 == 0:
                yield task, 'Return only the gate number or UNKNOWN if missing.', (
                    f'Route to gate list: {board}. Which gate does {name} use?'), target
            else:
                yield task, 'Tulis nomor gerbang saja atau UNKNOWN jika tidak tercantum.', (
                    f'Daftar gerbang tiap rute: {board}. Rute {name} lewat gerbang berapa?'), target


def render(system, question):
    return (f'<|im_start|>system\n{system}<|im_end|>\n'
            f'<|im_start|>user\n{question}<|im_end|>\n<|im_start|>assistant\n')


def inputs():
    rows = list(questions())
    prompts = [render(s, q) for _, s, q, _ in rows]
    cpu.need(len(set(prompts)) == len(rows) == 96, 'Missing or repeated question')
    return rows, prompts


def predict(engine, base, tmp, binary=None):
    from tokenizers import Tokenizer
    check_base(base, 'setup-world.py')
    tokenizer = Tokenizer.from_file(str(base/'tokenizer.json'))
    rows, prompts = inputs()
    def encode(text):
        return tokenizer.encode(text, add_special_tokens=False).ids

    ids = [encode(p) for p in prompts]
    cpu.need(all(0 < len(row) <= 504 for row in ids), 'Prompt too long')
    cpu.need(all(0 < len(encode(a)) <= 8 for *_, a in rows), 'Reference answer too long')
    if engine == 'spyrm':
        source = tmp/'prompts.jsonl'
        source.write_text(b.dump([{'prompt': p} for p in prompts]), encoding='utf-8')
        result = run([sys.executable, '-B', HERE/'generate.py', 'predict', '--base', base,
                      '--device', 'cpu', '--prompts', source, '--max-tokens', '8'])
        event = json.loads(result.splitlines()[-1])
        cpu.need(event.get('kind') == 'done' and not event['trimmed'], 'Spyrm prediction failed')
        return event['predictions']
    if engine == 'pythia':
        cpu.need(run([binary, '--version']).strip() == 'pythia 1.9.0', 'Wrong Pythia version')
        answers = []
        for prompt, expected in zip(prompts, ids, strict=True):
            tokens = run([binary, 'tokenize', base, prompt])
            actual = [int(v) for v in re.findall(r'(?m)^ *(\d+) +"', tokens)]
            cpu.need(actual == expected, 'Pythia tokenizer mismatch')
            output = run([binary, 'generate', base, '--prompt', prompt, '--cpu', '--temp', '0',
                          '--repeat', '1', '--seed', '0', '--max', '8'])
            cpu.need(output.startswith(prompt), 'Unexpected Pythia output')
            answers.append(output[len(prompt):])
        return answers
    # Reuse the travel adapter. Each group shares one system message, and
    # conversation_tokens verifies every token ID before each Langrad turn.
    adapter = SEARCH['build'](binary, tmp, 'engine', 'spyrm_travel', TRAVEL['ADAPTER'])
    answers = [None] * len(rows)
    for system in dict.fromkeys(s for _, s, _, _ in rows):
        indices = [i for i, row in enumerate(rows) if row[1] == system]
        pairs = [(rows[i][2], ids[i]) for i in indices]
        result = json.loads(run([adapter, base], [system, pairs]))
        for i, output in zip(indices, result, strict=True):
            answers[i] = output
    return answers


def fingerprint(data):
    return sha256(json.dumps(data, separators=(',', ':'), sort_keys=True).encode()).hexdigest()


def inference_score(predictions):
    rows, prompts = inputs()
    cpu.need(set(predictions) == set(VERSIONS), 'Missing runtime')
    groups = {}
    for engine, guesses in predictions.items():
        cpu.need(isinstance(guesses, list) and len(guesses) == len(rows), 'Incomplete inference.')
        for (task, _, _, target), guess in zip(rows, guesses, strict=True):
            cpu.need(isinstance(guess, str) and len(guess) <= 256, 'Malformed prediction')
            counts = groups.setdefault(task, dict.fromkeys(VERSIONS, 0))
            counts[engine] += int(guess.strip() == target)
    same = sum(len({x.strip() for x in triple}) == 1 for triple in zip(*predictions.values(), strict=True))
    return dict(checkpoint=BASE, inputDigest=fingerprint(prompts), predictions=predictions,
                size=len(rows), exact=groups, sameAfterTrim=same)


def collect(work):
    # Store only predictions and timings. Reconstruct prompts and references
    # from the public fixtures when rescoring so the questions cannot drift.
    report = cpu.collect(work, HEADER)
    trained = {}
    for task, result in report['tasks'].items():
        records = []
        for run_info in result['runs']:
            answers = [item['predictions'][run_info['engine']][str(run_info['seed'])]
                       for item in result['cases']]
            records.append(dict(run_info, outputs=answers))
        trained[task] = dict(datasetSha256=result['datasetSha256'], runs=records)
    replies = {}
    request_hash = fingerprint(inputs()[1])
    for name in VERSIONS:
        entry = cpu.read(work/f'{name}-base.json')
        cpu.need(entry['engine'] == name and entry['checkpoint'] == BASE and
                 entry['inputDigest'] == request_hash, 'Wrong inputs')
        replies[name] = entry['predictions']
    return dict(HEADER, trained=trained, inference=inference_score(replies))


def intervals(document, draws=10000):
    """Bootstrap whole prompts, stratifying by task and retaining all three seeds."""
    verify(document)
    cpu.need(draws >= 40, 'Need at least 40 resamples')
    result = {}
    for other in ('pythia', 'langrad'):
        rng = random.Random(42)
        strata = []
        for task in cpu.TASKS:
            runs = document['trained'][task]['runs']
            targets = b.splits(task)[2]
            differences = []
            for i, row in enumerate(targets):
                wins = sum((1 if run['engine'] == 'spyrm' else -1) for run in runs
                           if run['engine'] in ('spyrm', other)
                           and run['outputs'][i].strip() == row['completion'].strip())
                differences.append(wins)
            strata.append(differences)
        sample = sorted(sum(sum(rng.choices(group, k=len(group))) for group in strata)
                        for _ in range(draws))
        points = [sum(map(sum, strata)), sample[draws//40 - 1], sample[draws * 39//40 - 1]]
        result[other] = [round(x * 100 / 216, 2) for x in points]
    return result


def verify(document):
    cpu.need({k: v for k, v in document.items() if k not in ['trained', 'inference']} == HEADER,
             'Unexpected engines or study configuration')
    trained = document['trained']
    cpu.need(set(trained) == set(cpu.TASKS), 'Missing training task')
    scores = {}
    for task, data in trained.items():
        fixture = b.dump(sum(b.splits(task), []))
        cpu.need(sha256(fixture.encode()).hexdigest() == data['datasetSha256'], 'Dataset mismatch')
        runs = data['runs']
        order = [(engine, seed) for engine in VERSIONS for seed in b.SEEDS]
        cpu.need([(r['engine'], r['seed']) for r in runs] == order, 'Missing or repeated run')
        counts = scores[task] = dict.fromkeys(VERSIONS, 0)
        for entry in runs:
            outputs = entry['outputs']
            cpu.need(isinstance(outputs, list) and all(isinstance(v, str) and len(v) <= 256
                                                       for v in outputs), 'Malformed output')
            cpu.need(b.score(outputs, task) == entry['scores'], 'Training check failed')
            cpu.need(0 < entry['trainSeconds'] < 600, 'Time out of range')
            counts[entry['engine']] += entry['scores']['exact']
    inference = document['inference']
    cpu.need(inference_score(inference['predictions']) == inference, 'Inference check failed')

    def totals(by_group):
        return {k: sum(row[k] for row in by_group.values()) for k in VERSIONS}

    return dict(trained=scores, trainedTotal=totals(scores), inference=inference['exact'],
                inferenceTotal=totals(inference['exact']), sameAfterTrim=inference['sameAfterTrim'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest='mode')
    check = modes.add_parser('check')
    check.add_argument('file', nargs='?', type=Path, default=HERE.parent/'docs/three-way.json')
    gather = modes.add_parser('collect')
    gather.add_argument('work', type=Path)
    train = modes.add_parser('train-langrad')
    train.add_argument('langrad', type=Path)
    train.add_argument('smollm', type=Path)
    train.add_argument('work', type=Path)
    direct = modes.add_parser('predict')
    direct.add_argument('engine', choices=VERSIONS)
    direct.add_argument('qwen', type=Path)
    direct.add_argument('program', nargs='?', type=Path, help='Pythia CLI or Langrad checkout')
    args = parser.parse_args()
    if args.mode in (None, 'check'):
        path = getattr(args, 'file', HERE.parent/'docs/three-way.json')
        document = cpu.read(path)
        print(json.dumps(dict(verify(document), pairedDifference95=intervals(document)), indent=2))
        return
    if args.mode == 'collect':
        result = collect(args.work)
        verify(result)
        print(json.dumps(result, separators=(',', ':')))
        return
    os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1', RAYON_NUM_THREADS='2',
                      TOKENIZERS_PARALLELISM='false', CARGO_PROFILE_RELEASE_DEBUG='0')
    with TemporaryDirectory() as temp:
        tmp = Path(temp).resolve()
        if args.mode == 'train-langrad':
            fit_langrad(args.langrad.resolve(), args.smollm.resolve(), args.work.resolve(), tmp)
        else:
            if args.engine != 'spyrm' and not args.program:
                parser.error('Provide a Pythia executable or Langrad checkout')
            answers = predict(args.engine, args.qwen.resolve(), tmp,
                              args.program.resolve() if args.program else None)
            cpu.need(len(answers) == len(inputs()[0]), 'Incomplete inference')
            print(json.dumps(dict(engine=args.engine, checkpoint=BASE,
                                  inputDigest=fingerprint(inputs()[1]), predictions=answers)))


if __name__ == '__main__':
    main()
