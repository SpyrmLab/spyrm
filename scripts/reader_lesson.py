"""Build a local reading lesson. Uses the original pinned TyDi QA files only.
SPDX-License-Identifier: MIT
"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import random
import subprocess
import unicodedata

FILES = {'train': (26918058, '8139944554bcd89f6c4b167b93c9a63ec44a6d97b8caebe049061f78fcc0e786'),
         'validation': (2484180, '38760fbfc8fa4d0765026d56cfbb65a39231ad8cf5afef40f9c962a26bd3f94d')}
LANGS = {'english': 'en', 'indonesian': 'id', 'korean': 'ko'}


def read(root, split):
    import pyarrow as pa
    import pyarrow.parquet as pq
    data = (root / ('tydi-' + split + '.parquet')).read_bytes()
    if (len(data), sha256(data).hexdigest()) != FILES[split]:
        raise ValueError('Use the pinned TyDi QA secondary split.')
    return pq.ParquetFile(pa.BufferReader(data)).read(use_threads=False).to_pylist()


def keys(row):
    def clean(value):
        return ' '.join(unicodedata.normalize('NFKC', value).casefold().split())
    return {(k, clean(row[k])) for k in ['title', 'context', 'question'] if clean(row[k])}


def lesson(source, count, seed):
    rng = random.Random(seed)
    excluded = set()
    # Never use validation articles for training, selecting or making distractors.
    for row in read(source, 'validation'):
        excluded.update(keys(row))
    rows = read(source, 'train')
    rng.shuffle(rows)
    selected = {lang: [] for lang in LANGS.values()}
    for row in rows:
        lang = LANGS.get(row['id'].split('-')[0])
        if not lang or len(selected[lang]) >= count or excluded.intersection(keys(row)):
            continue
        q, passage = row['question'].strip(), row['context'].strip()
        answers = {s.strip() for s in row['answers']['text'] if s.strip()}
        if len(answers) != 1 or not 60 <= len(passage) <= (350 if lang == 'ko' else 510):
            continue
        answer = answers.pop()
        if not q or len(answer) > 75 or passage.count(answer) != 1 or answer.casefold() in q.casefold():
            continue
        if any(marker in passage+q for marker in ['<|', '|>', '://', '\x00', 'www.', '@']):
            continue
        excluded.update(keys(row))
        selected[lang].append(dict(lang=lang, question=q, answer=answer, passage=passage))
    if any(len(rows) < count for rows in selected.values()):
        raise ValueError('Not enough independent articles for the selected size.')
    return selected


def pairs(examples, seed, neighbors, contrasts=False, mixed=False):
    rng = random.Random(seed)
    built = []
    for lang, group in examples.items():
        for i, row in enumerate(group):
            refs = [row['passage']]
            answer = row['answer']
            alternatives = [x['passage'] for x in group if answer.casefold() not in x['passage'].casefold()]
            if i % 12 == 7 and alternatives:
                refs = [rng.choice(alternatives)]
                answer = 'UNKNOWN'
            elif alternatives and i % 3:
                refs.insert(0 if i % 4 == 0 else 1, rng.choice(alternatives))
            built.append(dict(lang=lang, question=row['question'], excerpts=refs, answer=answer))
    rng.shuffle(built)
    command = ['node', str(Path(__file__).with_suffix('.mjs'))]
    if neighbors:
        command.append('--neighbors')
        if contrasts:
            command.append('--contrasts')
            if mixed:
                command.append('--mixed')
        built = []
        for lang, group in examples.items():
            for i, row in enumerate(group):
                built.append(dict(**row, pos=i))
        rng.shuffle(built)
    process = subprocess.run(command,
                             input=json.dumps(built).encode(), stdout=subprocess.PIPE, check=True)
    return process.stdout


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('--per-language', type=int, default=120, choices=range(24, 501), metavar='24..500')
    parser.add_argument('--neighbors', action='store_true', help='Add similar distractors from this split.')
    parser.add_argument('--contrasts', action='store_true', help='Pair each question with a matching and a missing passage.')
    parser.add_argument('--mixed', action='store_true', help='Add one missing-evidence example for every three answerable questions.')
    args = parser.parse_args()
    if args.mixed:
        args.contrasts = True
    group = lesson(args.source, args.per_language+16, 817)
    data = {
        'train': pairs({lang: rows[16:] for lang, rows in group.items()}, 704, args.neighbors or args.contrasts, args.contrasts, args.mixed),
        'validation': pairs({lang: rows[:16] for lang, rows in group.items()}, 705, args.neighbors or args.contrasts, args.contrasts, args.mixed)
    }
    if args.contrasts:
        for split, content in data.items():
            lines = content.decode().splitlines()
            random.Random(822 if split == 'train' else 823).shuffle(lines)
            data[split] = ('\n'.join(lines)+'\n').encode()
    args.out.mkdir(mode=0o700, parents=True, exist_ok=False)
    for split, content in data.items():
        (args.out / (split+'.jsonl')).write_bytes(content)
        print(split, len(content.splitlines()), sha256(content).hexdigest())


if __name__ == '__main__':
    main()
