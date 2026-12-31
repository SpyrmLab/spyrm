"""Compare Spyrm and Langrad on shared TyDi QA passages. See docs/langrad-search.md.
SPDX-License-Identifier: MIT
"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile

from retrieve_check import PIN, SOURCE

LANGRAD = '9f414b5baab5b1183fc83d925c64539da39b10b1'
HERE = Path(__file__).resolve().parent
ADAPTER = r"""
use office::research::{Library, Passage};

fn main() {
    let (texts, questions): (Vec<String>, Vec<String>) =
        serde_json::from_reader(std::io::stdin().lock()).unwrap();
    let passages = texts.into_iter().enumerate().map(|(i, text)| Passage {
        number: i + 1, document: "corpus".into(), page: None, read: 0, text,
    }).collect();
    let db = Library { passages, failed: vec![] };
    let ranks: Vec<Vec<usize>> = questions.iter().map(|q|
        db.find(q, 4).iter().map(|p| p.number - 1).collect()
    ).collect();
    serde_json::to_writer(std::io::stdout().lock(), &ranks).unwrap();
}
"""


def build(repo, work, crate='office', example_name='spyrm_search', adapter=ADAPTER):
    # Compile from Git objects, leaving the user's checkout alone.
    archive = work / 'upstream.tar'
    subprocess.run(['git', '--no-replace-objects', '-C', repo, 'archive', '--format=tar',
                    '-o', archive, LANGRAD], check=True)
    with tarfile.open(archive) as bundle:
        bundle.extractall(work, filter='data')
    example = work / 'crates' / crate / 'examples' / (example_name + '.rs')
    example.parent.mkdir(exist_ok=True)
    with example.open('x', encoding='utf-8') as f:
        f.write(adapter)
    result = subprocess.run(['cargo', 'build', '--release', '--frozen', '-p', crate,
                             '--example', example_name, '--message-format=json-render-diagnostics'],
                            cwd=work, check=True, stdout=subprocess.PIPE)
    for message in map(json.loads, result.stdout.splitlines()):
        if message.get('executable') and message['target']['name'] == example_name:
            return Path(message['executable'])
    raise RuntimeError('Cargo did not report the built example')


def groups(path):
    import pyarrow as pa
    import pyarrow.parquet as pq
    raw = path.read_bytes()
    if sha256(raw).hexdigest() != PIN:
        raise ValueError('Use the pinned TyDi QA file at ' + SOURCE)
    dataset = {}
    for row in pq.ParquetFile(pa.BufferReader(raw)).read(use_threads=False).to_pylist():
        language = row['id'].split('-')[0]
        text = row['context']
        key = sha256(text.encode()).hexdigest()
        paragraphs, prompts = dataset.setdefault(language, ({}, []))
        paragraphs[key] = text
        if int(key[:8], 16) % 3:
            answers = {a for a in row['answers']['text'] if a and a in text}
            if not answers:
                raise ValueError('Missing reference span')
            prompts.append((key, row['question'], answers))
    if len(dataset) != 9 or sum(len(p) for _, p in dataset.values()) != 3454:
        raise ValueError('Evaluation split changed')
    return dataset


def windows(text):
    start = 0
    while start < len(text):
        end = min(start + 480, len(text))
        if end < len(text):
            space = text.rfind(' ', start + 240, end + 1)
            if space >= 0:
                end = space
        yield text[start:end]
        if end == len(text):
            return
        start = end - 64


def run(command, payload, count, size):
    reply = subprocess.run(command, check=True, input=payload, stdout=subprocess.PIPE)
    ranks = json.loads(reply.stdout)
    if not isinstance(ranks, list) or len(ranks) != count:
        raise ValueError('Incomplete output')
    for row in ranks:
        if (not isinstance(row, list) or len(row) > 4 or
                any(type(i) is not int or not 0 <= i < size for i in row) or
                len(set(row)) != len(row)):
            raise ValueError('Invalid rank list')
    return ranks


def measure(paragraphs, prompts, executable):
    passages = [(k, w) for k in sorted(paragraphs) for w in windows(paragraphs[k])]
    payload = json.dumps([[w for _, w in passages], [q for _, q, _ in prompts]],
                         ensure_ascii=False, separators=(',', ':')).encode()
    ranks = [run(command, payload, len(prompts), len(passages)) for command in
             (['node', HERE / 'langrad-search.mjs'], [executable])]
    scores = dict(paragraphs=len(paragraphs), passages=len(passages), questions=len(prompts),
                  spyrmBlank=0, langradBlank=0, first=[0]*4, top4=[0]*4)
    for (key, _, answers), a, b in zip(prompts, *ranks, strict=True):
        def hit(row):
            return any(passages[i][0] == key and any(t in passages[i][1] for t in answers)
                       for i in row)
        scores['spyrmBlank'] += not a
        scores['langradBlank'] += not b
        for label, n in [('first', 1), ('top4', 4)]:
            # Neither, Spyrm only, Langrad only, both.
            scores[label][int(hit(a[:n])) + 2 * hit(b[:n])] += 1
    return {'counts': scores, 'requestSha256': sha256(payload).hexdigest(),
            'ranksSha256': sha256(json.dumps(ranks, separators=(',', ':')).encode()).hexdigest()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('langrad', type=Path)
    parser.add_argument('parquet', type=Path)
    args = parser.parse_args()
    dataset = groups(args.parquet)
    results = {}
    with tempfile.TemporaryDirectory() as temp:
        binary = build(args.langrad.resolve(), Path(temp).resolve())
        for lang in sorted(dataset):
            print('Checking', lang, file=sys.stderr, flush=True)
            results[lang] = measure(*dataset[lang], binary)
    counts = [row['counts'] for row in results.values()]
    total = {k: [sum(group) for group in zip(*(r[k] for r in counts), strict=True)]
             if isinstance(v, list) else sum(r[k] for r in counts)
             for k, v in counts[0].items()}
    print(json.dumps({'source': SOURCE, 'sha256': PIN, 'langrad': LANGRAD,
                      'spyrmEvidenceSha256': sha256((HERE.parent / 'public/library/evidence.mjs').read_bytes()).hexdigest(),
                      'split': 'evaluation', 'order': ['neither', 'spyrmOnly', 'langradOnly', 'both'],
                      'totals': total, 'languages': results}, indent=2))


if __name__ == '__main__':
    main()
