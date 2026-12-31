"""Independent reading follow-up. No training, downloads or user data.
SPDX-License-Identifier: MIT
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
from bridge_data import HOT, INSTRUCTION
from member_data import READING, EXTRACT, QUESTIONS, normalize
from corpus import audit, load_splits, check_pack

ROOT = Path(__file__).resolve().parents[1]
GROUPS = ('id', 'ko', 'bridge', 'comparison')
SQUAD = ('https://rajpurkar.github.io/SQuAD-explorer/dataset/dev-v2.0.json', 4370528,
         '80a5225e94905956a6446d296ca1093975c4d3b3260f1d6c8f68bc2ab77182d8')


def verified(path, record):
    _, size, digest = record
    if path.is_symlink() or path.stat().st_size != size:
        raise ValueError('Use the original pinned article shard.')
    with path.open('rb') as source:
        if hashlib.file_digest(source, 'sha256').hexdigest() != digest:
            raise ValueError('Source bytes changed.')


def additional(root, raw, n):
    import pyarrow.parquet as pq
    check_pack(root)
    splits = load_splits(root)
    reserved = set()
    for records in splits.values():
        for r in records:
            reserved.add(normalize(str(r['key'])))
            q = r.get('question') or r['prompt']
            if r.get('mode') == 'span':
                _, passage, q = q.split('\n\n')
                for line in passage.splitlines():
                    reserved.update(map(normalize, line.split(' — ', 1)))
            reserved.add(normalize(q))
    for split in ['train', 'validation']:
        name = f'tydi-{split}.parquet'
        verified(raw / name, READING[name])
        data = pq.ParquetFile(raw / name).read(columns=['title'], use_threads=False)
        reserved.update(normalize(r['title']) for r in data.take(
            QUESTIONS[split+'id'] + QUESTIONS[split+'ko']).to_pylist())

    keep = {g: [] for g in GROUPS}

    def add(key, group, question, passage, answer, sources):
        if len(keep[group]) >= n:
            return
        if (not answer or answer not in passage or not 1 <= len(question) <= 450 or
                not 1 <= len(passage) <= 1800 or len(answer.encode()) > 140 or
                len((passage + question).encode()) > 3200 or
                any(f in passage + question for f in ('<|', '|>', '\n\n', '\0', '\ufffd'))):
            return
        keys = set(map(normalize, [key, question, *sources]))
        if not all(keys) or keys & reserved:
            return
        reserved.update(keys)
        lang = 'en' if group in GROUPS[2:] else group
        item = dict(key=key, lang=lang, mode='span', answer=answer,
                    question=EXTRACT.get(lang, INSTRUCTION)+'\n\n'+passage+'\n\n'+question)
        if lang == 'en':
            item['kind'] = group
        keep[group].append(item)

    # Take the first eligible rows in upstream file order, without any
    # conditioning on model behavior. Hold out titles as well as row IDs.
    for r in pq.ParquetFile(raw/'tydi-validation.parquet').read(use_threads=False).to_pylist():
        lang = {'indonesian':'id', 'korean':'ko'}.get(r['id'].split('-')[0])
        if not lang:
            continue
        answers = r['answers']['text']
        if len(set(answers)) != 1:
            continue
        q, p, a = r['question'].strip(), r['context'].strip(), answers[0].strip()
        if p.count(a) == 1 and a.casefold() not in q.casefold():
            add('tydi-'+r['id'], lang, q, p, a, [r['title'], p])

    source = 'hotpot-validation.parquet'
    verified(raw/source, HOT[source])
    for chunk in pq.ParquetFile(raw/source).iter_batches(batch_size=256, use_threads=False):
        for r in chunk.to_pylist():
            group = r['type']
            a, q = r['answer'].strip(), r['question'].strip()
            titles = set(r['supporting_facts']['title'])
            if (group not in GROUPS[2:] or len(titles) != 2 or a.casefold() in ('yes','no') or
                    group == 'comparison' and a not in titles or
                    group == 'bridge' and a.casefold() in q.casefold()):
                continue
            pair = [(t, ''.join(s).strip()) for t, s in zip(
                r['context']['title'], r['context']['sentences'], strict=True) if t in titles]
            if len(pair) == 2 and {t for t, _ in pair} == titles:
                p = '\n'.join(t+' — '+s for t,s in pair)
                add('hotpot-'+r['id'], group, q, p, a, [v for part in pair for v in part])
        if all(len(keep[g]) == n for g in GROUPS[2:]):
            break
    if any(len(rows) != n for rows in keep.values()):
        raise ValueError('Insufficient disjoint data. '+str({g:len(rows) for g,rows in keep.items()}))
    extra = [item for group in keep.values() for item in group]
    audit({**splits, 'followup': extra})
    return extra, reserved


def unanswered(raw, reserved):
    # Two passages per article. Each has one unambiguous extractive
    # question and a separate unanswerable question by the annotators.
    path = raw/'squad-dev-v2.0.json'
    verified(path, SQUAD)
    rows = []
    for article in json.loads(path.read_bytes())['data']:
        title = normalize(article['title'])
        if title in reserved:
            continue
        picked = []
        for paragraph in article['paragraphs']:
            passage = paragraph['context'].strip()
            if (not passage or len(passage) > 1800 or len(passage.encode()) > 3000 or
                    normalize(passage) in reserved or '\n\n' in passage or '<|' in passage or '|>' in passage):
                continue
            pair = {}
            for qa in paragraph['qas']:
                q = qa['question'].strip()
                if (not q or len(q) > 450 or normalize(q) in reserved or
                        any(c in q for c in ('<|','|>','\n\n'))):
                    continue
                targets = {v['text'].strip() for v in qa['answers']}
                empty = qa['is_impossible']
                if (empty and targets) or (not empty and len(targets) != 1):
                    continue
                answer = '∅' if empty else targets.pop()
                if not empty and (not answer or answer not in passage or len(answer.encode()) > 140):
                    continue
                key = 'squad2-'+qa['id']
                pair.setdefault(empty,dict(key=key, lang='en', kind='absent' if empty else 'present',
                    mode='abstain' if empty else 'span', question=INSTRUCTION+'\n\n'+passage+'\n\n'+q, answer=answer))
                if len(pair) == 2:
                    break
            if len(pair) == 2:
                picked.extend([pair[False],pair[True]])
                reserved.add(normalize(passage))
                for r in pair.values():
                    reserved.add(normalize(r['question'].split('\n\n')[-1]))
            if len(picked) == 4:
                reserved.add(title)
                rows.extend(picked)
                break
        if len(rows) == 128:
            break
    if len(rows) != 128 or len({r['key'] for r in rows}) != len(rows):
        raise ValueError('Expected 64 disjoint pairs on 32 SQuAD articles.')
    return rows


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--runtime', type=Path, default=ROOT/'runtime')
    parser.add_argument('--raw', type=Path)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    os.umask(0o077)
    raw = args.raw or args.runtime/'field-inputs'
    records, reserved = additional(args.runtime, raw, 64)
    records.extend(unanswered(raw, reserved))
    content = json.dumps(dict(format=1, test=records), ensure_ascii=False, sort_keys=True).encode()
    print(len(records), hashlib.sha256(content).hexdigest())
    with args.out.open('xb') as file:
        file.write(content)
