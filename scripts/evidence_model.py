"""Optional 0.5B question and source checker. SPDX-License-Identifier: MIT

Independent of the user-selected generator. No proposed answer or previous
turns are sent to the classifier. Its decisions are advisory.
"""
import argparse
from hashlib import sha256
import json
import math
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace

from field_benchmark import GENERATE, MODEL, chat, sha
from generate import encode, load_base

# Digests of rendered examples, including the full chat wrapper. The
# confirmation sets do not enter training, validation or calibration.
DIGESTS = {
    'train': '9c1606068aaeb97ef68902f57a4544ffb0e73b0e88ab97e10bbd6c5ddb573bbb',
    'validation': '4194a20827b93c691e077c75f6b667d8bc179fbcbe64393b31ce7afa8cab71a1',
    'calibration': '56a68db536fd44628eb54e6128b2523e19931db4f2da328142dc6142b814f2e7',
    'check': '836104bf2696635c619121a1aa3a9d09bbc04dd736631d7082c009cd5183dbc3',
    'prior': 'b3eadacafbf70822a0f5fd096f0a6788e61378b7b8b5f24dd5f3f36010bff3f8',
    'review': '0be8d9a2dfa739c31eea453001908751c7835c14bae716b4331e73467b755e87'
}
RULE = ('Read the stated evidence only. Answer Y if the question can be answered using the passage, '
        'including by combining several facts. Answer N if the question assumes something incorrect '
        'or the necessary details are missing.')


def require(condition):
    if not condition:
        raise ValueError('Check the evidence files and model revision.')


def source_request(passage, question):
    def clean(s):
        return s.replace('<|', '‹|').replace('|>', '|›')
    return chat('reading', RULE+'\n\nPassage:\n'+clean(passage)+'\nQuestion:\n'+clean(question)+'\nSupported?')


def examples(items):
    for row in items:
        _, passage, question = row['question'].split('\n\n')
        yield dict(prompt=source_request(passage, question), completion='N' if row['answer'] == '∅' else 'Y')


def encoded(rows):
    return ''.join(json.dumps(row, ensure_ascii=False, separators=(',', ':'))+'\n' for row in rows).encode()


def inputs(args, subset):
    def read(root, name):
        return json.loads((root/(name+'.json')).read_bytes())
    if subset == 'prior':
        rows = json.loads(args.confirmation.read_bytes())['test']
    elif subset == 'train':
        rows = read(args.evidence, 'train') + read(args.evidence, 'extra')
    elif subset in ('calibration', 'review'):
        split = 'validation' if subset == 'calibration' else 'review'
        pairs = read(args.runtime, 'member-lessons')[split]
        articles = read(args.runtime, 'bridge-lessons')[split]
        rows = read(args.evidence, split)
        for a, b in zip(pairs['id'], pairs['ko'], strict=True):
            rows += [a, b]
        rows.extend(articles)
    else:
        rows = read(args.evidence, subset)
    records = list(examples(rows))
    require(sha256(encoded(records)).hexdigest() == DIGESTS[subset])
    return records


def train(args):
    require(not args.adapter.exists() and not args.adapter.is_symlink())
    require(sha(args.base/'model.safetensors') == MODEL)
    training = inputs(args, 'train')
    validation = inputs(args, 'validation')
    inputs(args, 'calibration')
    with TemporaryDirectory(prefix='spyrm-evidence-') as folder:
        a, b = (Path(folder)/file for file in ['train.jsonl', 'validation.jsonl'])
        a.write_bytes(encoded(training))
        b.write_bytes(encoded(validation))
        subprocess.run([sys.executable, '-B', str(GENERATE), 'train', '--base', str(args.base),
                        '--train', str(a), '--validation', str(b), '--out', str(args.adapter),
                        '--device', args.device, '--epochs', '1', '--batch', '2', '--layers', '24',
                        '--targets', 'attn', '--rank', '8', '--schedule', 'cosine', '--warmup', '5',
                        '--seed', '42', '--lr', '0.00002', '--select', 'best'], check=True)


def model_reader(args):
    import mlx.core as mx
    from mlx_lm.tuner.utils import load_adapters
    mx.set_cache_limit(192*2**20)
    options = SimpleNamespace(command='predict', base=args.base, adapter=args.adapter, device=args.device)
    model, tokenizer, _, info = load_base(options)
    require(info and info['base']['model.safetensors'] == MODEL and not info['bos'])
    load_adapters(model, str(args.adapter))
    model.eval()
    labels = [tokenizer.encode(label, add_special_tokens=False) for label in ['Y', 'N']]
    require(all(len(label) == 1 for label in labels))
    ids = mx.array([label[0] for label in labels])

    def margin(prompt):
        # The tokenizer receives the prompt only. Query the two next-token
        # logits. This score is not a probability of a correct answer.
        prefix, _ = encode({'prompt': prompt}, tokenizer)
        logits = model(mx.array([prefix]))[0, -1, ids].astype(mx.float32)
        result = (logits[0]-logits[1]).item()
        require(math.isfinite(result))
        return result
    return margin


def cutoff(rows, scores):
    require(len(rows) == len(scores) == 52 and all(math.isfinite(v) for v in scores))
    positives = sorted(score for item, score in zip(rows, scores) if item['completion'] == 'Y')
    require(len(positives) == 36)
    # Flag strictly below the third-smallest margin. Ties do not trigger.
    return positives[2]


def totals(rows, scores, threshold):
    require(len(scores) == len(rows))
    def count(label):
        subset = [s for r, s in zip(rows, scores) if r['completion'] == label]
        return dict(flagged=sum(s < threshold for s in subset), count=len(subset))
    return dict(supported=count('Y'), unsupported=count('N'))


def profile(args):
    return dict(format='spyrm-source-1', base=MODEL, weights=sha(args.adapter/'adapters.safetensors'),
                config=sha(args.adapter/'adapter_config.json'), training=DIGESTS['train'],
                calibration=DIGESTS['calibration'])


def evaluate(args):
    manifest = args.adapter/'source-check.json'
    if args.command == 'train':
        train(args)
    margin = model_reader(args)
    if args.command in ('train', 'calibrate'):
        rows = inputs(args, 'calibration')
        scores = [margin(r['prompt']) for r in rows]
        threshold = cutoff(rows, scores)
        meta = dict(**profile(args), threshold=threshold, validation=totals(rows, scores, threshold))
        with manifest.open('x') as f:
            print(json.dumps(meta, allow_nan=False), file=f)
        print(json.dumps(meta))
        return
    info = json.loads(manifest.read_bytes())
    require(all(info[k] == v for k, v in profile(args).items()))
    threshold = info['threshold']
    require(type(threshold) in (float, int) and math.isfinite(threshold))
    if args.command == 'predict':
        data = json.loads(args.prompts.read_bytes())
        require(set(data) == {'passage', 'question'})
        result = margin(source_request(data['passage'], data['question']))
        print(json.dumps(dict(kind='done', flagged=result < threshold)))
    else:
        for name in ['review', 'prior', 'check']:
            rows = inputs(args, name)
            scores = [margin(r['prompt']) for r in rows]
            print(json.dumps(dict(test=name, **totals(rows, scores, threshold),
                                  digest=sha256(json.dumps(scores).encode()).hexdigest())), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=('train', 'predict', 'test', 'calibrate'))
    parser.add_argument('--base', type=Path, default=Path('runtime/qwen2.5'))
    parser.add_argument('--runtime', type=Path, default=Path('runtime'))
    parser.add_argument('--adapter', type=Path, default=Path('runtime/reader-check'))
    parser.add_argument('--evidence', type=Path)
    parser.add_argument('--confirmation', type=Path)
    parser.add_argument('--prompts', type=Path)
    parser.add_argument('--device', choices=('gpu','cpu'), default='cpu' if sys.platform.startswith('linux') else 'gpu')
    args = parser.parse_args()
    if args.command == 'predict' and not args.prompts:
        parser.error('Pass --prompts with a private input file.')
    if args.command != 'predict' and not args.evidence:
        parser.error('Pass --evidence with the prepared support directory.')
    if args.command == 'test' and not args.confirmation:
        parser.error('Supply the original --confirmation file.')
    os.umask(0o077)
    try:
        evaluate(args)
    except ValueError as e:
        print(json.dumps(dict(kind='error', error=str(e))))
        sys.exit(1)
