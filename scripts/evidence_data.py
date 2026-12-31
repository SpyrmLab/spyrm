"""Fresh, article-separated support checks from the official SQuAD v2 data.
SPDX-License-Identifier: MIT
"""
import argparse
import json
import hashlib
import os
from pathlib import Path
from confirm_reading import additional, verified, SQUAD, normalize, GROUPS
from corpus import audit, load_splits
TRAIN = ('https://rajpurkar.github.io/SQuAD-explorer/dataset/train-v2.0.json', 42123633,
         '68dcfbb971bd3e96d5b46c7177b16c1a4e7d4bdef19fb204502738552dede002')
CONFIRM = '5eb10d3696dcd987be05da8fcc0a3e84d9596e0b5199b6d4031979fd3a460c99'
SIZES = dict(prompt=(24, 1), train=(80, 4), validation=(8, 2), review=(8, 2), check=(96, 2))
REQUEST = ('Answer with the shortest exact quote from the passage. If the passage does not '
           'support an answer, respond with ∅. Do not add any explanation.')


def make(root, raw, original):
    verified(raw / 'squad-train-v2.0.json', TRAIN)
    verified(raw / 'squad-dev-v2.0.json', SQUAD)
    content = original.read_bytes()
    if hashlib.sha256(content).hexdigest() != CONFIRM:
        raise ValueError('Use the fixed confirmation set.')
    before = json.loads(content)['test']
    prior = {r['key'] for r in before}
    rows, reserved = additional(root, raw, 88)
    new = [r for r in rows if r['key'] not in prior]
    if len(new) != 96 or any(sum((r.get('kind') or r['lang']) == name for r in new) != 24 for name in GROUPS):
        raise ValueError('Expected 24 further questions per group.')
    for article in json.loads((raw / 'squad-dev-v2.0.json').read_bytes())['data']:
        reserved.add(normalize(article['title']))
        for p in article['paragraphs']:
            reserved.add(normalize(p['context']))
            reserved.update(normalize(q['question']) for q in p['qas'])

    def pair(p, seen):
        paragraph = p['context'].strip()
        if not 100 <= len(paragraph.encode()) <= 1200 or normalize(paragraph) in seen:
            return []
        choices = {}
        for r in p['qas']:
            empty = r['is_impossible']
            if empty in choices:
                continue
            q = r['question'].strip()
            if (not 10 <= len(q.encode()) <= 200 or not normalize(q) or normalize(q) in seen or
                    any(x in q+paragraph for x in ['\n\n', '<|', '|>', '\0', '∅', '\ufffd'])):
                continue
            if any(normalize(x['stem']) == normalize(q) for x in choices.values()):
                continue
            if empty:
                if r['answers']:
                    continue
                gold = '∅'
            else:
                answers = {a['text'].strip() for a in r['answers']}
                if len(answers) != 1:
                    continue
                gold = answers.pop()
                if not gold or len(gold.encode()) > 110 or gold not in paragraph:
                    continue
            choices[empty] = dict(key='squad2-'+r['id'], lang='en', stem=q,
                kind='absent' if empty else 'present', mode='abstain' if empty else 'span',
                question=REQUEST+'\n\n'+paragraph+'\n\n'+q, answer=gold)
            if len(choices) == 2:
                return [choices[False], choices[True]]
        return []

    # Take complete article groups in upstream order. A pair always
    # stays together. No row depends on predictions or popularity.
    articles = iter(json.loads((raw / 'squad-train-v2.0.json').read_bytes())['data'])
    held, training_titles = {}, []
    for name, (n, k) in SIZES.items():
        items = []
        for article in articles:
            title = normalize(article['title'])
            if not title or title in reserved:
                continue
            found, local = [], {title}
            for passage in article['paragraphs']:
                picked = pair(passage, reserved | local)
                if picked:
                    local.add(normalize(passage['context']))
                    for r in picked:
                        local.add(normalize(r.pop('stem')))
                        found.append(r)
                if len(found) == k*2:
                    if name == 'train':
                        training_titles.append(article)
                    items.extend(found)
                    reserved.update(local)
                    break
            if len(items) == n*k*2:
                break
        if len(items) != n*k*2:
            raise ValueError('Insufficient pairs for '+name)
        held[name] = items
    held['check'].extend(new)
    # Preserve the five fixed partitions exactly. Additional pairs may
    # only come from the already designated training articles, after
    # reserving each title, passage and question used by any other split.
    extras = []
    for article in training_titles:
        count = 0
        for passage in article['paragraphs']:
            picked = pair(passage, reserved)
            if not picked:
                continue
            reserved.add(normalize(passage['context']))
            for r in picked:
                reserved.add(normalize(r.pop('stem')))
                extras.append(r)
            count += 1
            if count >= 16:
                break
    held['extra'] = extras
    extra = {**held, 'before': before}
    audit({**load_splits(root), **{'evidence-'+k:v for k,v in extra.items()}})
    return held


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--runtime', type=Path, required=True)
    p.add_argument('--raw', type=Path)
    p.add_argument('--confirmation', type=Path, required=True)
    p.add_argument('--out', type=Path, required=True)
    args = p.parse_args()
    os.umask(0o077)
    raw = args.raw or args.runtime/'field-inputs'
    data = make(args.runtime, raw, args.confirmation)
    args.out.mkdir(parents=True, exist_ok=True)
    for name, items in data.items():
        body = json.dumps(items, ensure_ascii=False, sort_keys=True).encode()
        print(name, len(items), len(body), hashlib.sha256(body).hexdigest())
        with (args.out/(name+'.json')).open('xb') as file:
            file.write(body)
