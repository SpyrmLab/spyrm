"""Longer math training and unseen GSM8K prompts. SPDX-License-Identifier: MIT"""
from hashlib import sha256
import json
import re
from corpus import audit, load_splits
from world_data import RAW, read_lines, keyed, mathematics, normal
from workshop import exact_operation


FINAL = 'dc029c651496fd652c9d8c3c0c1cca438bc5dfbd51064c90758d60b5d6aef12a'
FINGERPRINTS = {
    'words': ('c973af1d4d358f70037380ea57e04e8a1da918a39769e0244c03f6d5028e6ab7',
              'bbeb688c9a2c9d55b6db0a54ff9b1116360b32ef2879bba490cf1b498c138f14'),
    'equations': ('1099eff6e1ab007164c4c8edf6049b4328f76c096e1c7d8119d7dd26fb7a0b22',
                  '032fed4ec9464a58aafc46f9ceaa5a28c0574f41a98d29e08c0e2466b4497327')
}


def require(condition, message='Check the intensive math data.'):
    if not condition:
        raise ValueError(message)


def serialize(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()


def jsonl(rows):
    return b''.join(serialize(r) + b'\n' for r in rows)


def checksum(data):
    return sha256(data).hexdigest()


def source(root, name):
    path = root / name
    require(not path.is_symlink() and path.is_file() and path.stat().st_size == RAW[name][1])
    require(checksum(path.read_bytes()) == RAW[name][2])
    return path


def courses(runtime, raw, base):
    """Select the course and development examples without using the new test set."""
    from tokenizers import Tokenizer
    from field_benchmark import chat
    original = load_splits(runtime)
    audit(original)
    group = [r for values in original.values() for r in values]
    keys = {str(row['key']) for row in group}
    questions = {normal(row.get('question') or row['prompt']) for row in group}
    require(sum(key.startswith('gsmtrain-') for key in keys) == 1000)
    require(sum(key.startswith('gsmtest-') for key in keys) == 192)
    tokenizer = Tokenizer.from_file(str(base/'tokenizer.json'))
    path = source(raw, 'gsmtrain')
    originals = list(read_lines(path))
    pool = []
    for row in sorted(mathematics(path, 7200, set(questions)), key=lambda r: keyed('deep-calibration-v1', r['key'])):
        require(row['key'] not in keys)
        text = originals[int(row['key'].split('-')[1])]['answer']
        operations = re.findall(r'<<([^<>]+)>>', text)
        if not 2 <= len(operations) <= 7 or text.count('<<') != len(operations):
            continue
        checked = [exact_operation(s) for s in operations]
        if not all(checked) or checked[-1][0] != int(row['answer'].split('####')[-1].replace(',', '')):
            continue
        if len(tokenizer.encode(chat('math', row['question']) + row['answer']).ids) > 429:
            continue
        pool.append(dict(**row, ops=operations))
        if len(pool) == 1088:
            break
    require(len(pool) == 1088)
    train, validation = pool[:1024], pool[1024:]
    questions.update(normal(row['question']) for row in pool)
    control = sorted(mathematics(path, 7200, questions), key=lambda r: keyed('depth-control', r['key']))[:96]
    expected = ['e3175ed6750ef485897fdf70a10e351028695adeccba8bfb2b587a763655924a',
                'ae9d042636be04ee61b64e1ef2df2a022905eac50ad1cb4323c38ae3e0ef1e1d',
                '24c5df6caac077104d5562a316fecf086f5372dd17fe44746d3775f585ef9ab3']
    require([checksum(jsonl(v)) for v in [train, validation, control]] == expected)
    splits = dict(**original, additional=train, extra_validation=validation, calibration=control)
    audit(splits)
    return splits


def blind(splits, raw):
    # No filtering for annotation quality on the untouched test examples.
    questions = {normal(r.get('question') or r['prompt']) for items in splits.values() for r in items}
    candidates = mathematics(source(raw, 'gsmtest'), 1400, questions)
    test = sorted(candidates, key=lambda r: keyed('depth-final', r['key']))[:128]
    audit(dict(**splits, final=test))
    require(len(test) == 128 and checksum(jsonl(test)) == FINAL)
    return test


def targets(rows, kind):
    require(kind in ('words', 'equations'))
    def answer(row):
        if kind == 'words':
            return row['answer']
        return '\n'.join(row['ops'] + ['#### ' + row['answer'].split('####')[-1].strip()])
    return [dict(key=r['key'], question=r['question'], answer=answer(r)) for r in rows]
