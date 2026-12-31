"""Reproduce the passage search study. Supply the pinned validation parquet locally.
SPDX-License-Identifier: MIT
"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess

SOURCE = ('https://huggingface.co/datasets/google-research-datasets/tydiqa/resolve/'
          'da78f23f9119363459acbaf46bf89426ff26c259/secondary_task/validation-00000-of-00001.parquet')
PIN = '38760fbfc8fa4d0765026d56cfbb65a39231ad8cf5afef40f9c962a26bd3f94d'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path', type=Path)
    parser.add_argument('--development', action='store_true')
    parser.add_argument('--gguf', type=Path, help='Also check generated answers on a subset, using Chrome WebGPU.')
    parser.add_argument('--comparison', type=Path, help='Compare a Qwen reading ZIP against its base on a second set.')
    parser.add_argument('--confirmation', action='store_true', help='Use the third cohort of 32 new questions per language.')
    parser.add_argument('--control', action='store_true', help='Remove the supporting passage and all annotated answers from the supplied excerpts.')
    parser.add_argument('--holdout', action='store_true', help='Use a fourth, independent question slice from offsets 80 to 111.')
    args = parser.parse_args()
    if args.holdout and not args.confirmation:
        parser.error('--holdout requires --confirmation.')
    if args.control and not args.confirmation:
        parser.error('--control requires --confirmation.')
    if args.confirmation and (args.development or not args.comparison):
        parser.error('--confirmation requires --comparison on the evaluation set.')
    if args.comparison and not args.gguf:
        parser.error('--comparison requires --gguf.')
    data = args.path.read_bytes()
    if len(data) != 2484180 or sha256(data).hexdigest() != PIN:
        parser.error('Use the pinned validation file from ' + SOURCE)
    import pyarrow as pa
    import pyarrow.parquet as pq
    rows = pq.ParquetFile(pa.BufferReader(data)).read(use_threads=False).to_pylist()
    dataset = {}
    for row in rows:
        lang = row['id'].split('-')[0]
        context = row['context']
        key = sha256(context.encode()).hexdigest()
        group = dataset.setdefault(lang, {'paragraphs': {}, 'prompts': []})
        group['paragraphs'][key] = context
        if (int(key[:8], 16) % 3 == 0) != args.development:
            continue
        answers = sorted({a for a in row['answers']['text'] if a and a in context})
        if not answers:
            raise ValueError('Missing reference span')
        group['prompts'].append([key, row['question'], answers])
    command = ['node', str(Path(__file__).with_suffix('.mjs'))]
    if args.gguf:
        command.append(str(args.gguf))
        if args.comparison:
            command.append(str(args.comparison))
            if args.confirmation:
                command.append('--control' if args.control else '--confirmation')
                if args.holdout:
                    command.append('--holdout')
    result = subprocess.run(command, check=True, input=json.dumps(dataset).encode(), stdout=subprocess.PIPE)
    print(json.dumps({'source': SOURCE, 'sha256': PIN,
                      'split': 'development' if args.development else 'evaluation',
                      'results': json.loads(result.stdout)}, indent=2))


if __name__ == '__main__':
    main()
