"""Evaluate one continuation of the cached brief answers. SPDX-License-Identifier: MIT"""
import argparse
import json
import os
from pathlib import Path

from brief_exam import digest, require, split, score, mark, contrast
from field_scores import grade


def evaluate(examples, root):
    before = mark(examples, root)
    study = digest(Path(__file__).with_name('brief-continue.mjs').read_bytes())
    outputs = {}
    for arm in ['direct', 'final']:
        rows = []
        for task, saved in zip(examples, before['rows'], strict=True):
            key = task['key']
            original = (root/f'{key}.json').read_bytes()
            reply = json.loads(original)[arm]
            old = saved[arm]
            after = old
            first = grade('writing', {}, reply['text'])
            again = first
            added = trimmed = False
            if old['clipped']:
                entry = json.loads((root/'continuations'/f'{key}-{arm}.json').read_bytes())
                require(entry['source'] == study and entry['origin'] == digest(original))
                require(entry['key'] == key and entry['arm'] == arm and entry['limit'] == 768)
                text = entry['text']
                require(text.startswith(reply['text']) and entry['added'] == (text != reply['text']))
                require(type(entry['clipped']) is bool and type(entry['trimmed']) is bool)
                require(entry['added'] or (entry['clipped'] and entry['tokens'] == 0))
                tests = [score(k, v, text) for k, v in zip(task['instruction_id_list'], task['kwargs'], strict=True)]
                again = grade('writing', {}, text)
                after = dict(digest=digest(text.encode()), checks=len(tests), passed=sum(tests),
                             all=all(tests) and not entry['clipped'], clipped=entry['clipped'])
                added = entry['added']
                trimmed = entry['trimmed']
            rows.append(dict(key=key, original=old, extended=after, added=added, trimmed=trimmed,
                             oldRepeat=first['repeat'], newRepeat=again['repeat']))
        changed = [r for r in rows if r['original']['clipped']]
        result = dict(total=len(rows), eligible=len(changed), expanded=sum(r['added'] for r in changed),
                      trimmed=sum(r['trimmed'] for r in changed), effects=contrast(rows, 'original', 'extended'))
        for part, column in [('original', 'oldRepeat'), ('extended', 'newRepeat')]:
            result[part] = dict(passed=sum(r[part]['passed'] for r in rows), all=sum(r[part]['all'] for r in rows),
                                clipped=sum(r[part]['clipped'] for r in rows),
                                repeat=round(sum(r[column] for r in changed) / max(1, len(changed)), 6),
                                above15=sum(r[column] > .15 for r in changed))
        outputs[arm] = result
    return dict(setup=before['setup'], continuation=study, results=outputs)



def restarts(examples, root):
    """A diagnostic of user-requested retries. Keep even unsuccessful restarts."""
    base = mark(examples, root)
    folder = root/'restarts'
    package = Path(__file__).resolve().parents[1]
    files = ['scripts/restart.mjs', 'engine/second-read.mjs', 'public/repetition.mjs']
    manifest = json.loads((folder/'all.json').read_bytes())
    require(manifest['code'] == [digest((package/f).read_bytes()) for f in files])
    require(manifest['source'] == digest((root/'setup.json').read_bytes()))
    records = []
    for task, saved, row in zip(examples, base['rows'], manifest['summary'], strict=True):
        key = task['key']
        original = (root/f'{key}.json').read_bytes()
        require(row['key'] == key and row['origin'] == digest(original) and type(row['flagged']) is bool)
        if not row['flagged']:
            continue
        fresh = (folder/f'{key}.json').read_bytes()
        item = json.loads(fresh)
        require(row['result'] == digest(fresh) and row['again'] in (True, False))
        require(item['code'] == manifest['code'] and item['origin'] == row['origin'] and item['key'] == key)
        text = item['text']
        require(type(item['clipped']) is bool and type(text) is str and text.strip())
        checks = [score(rule, data, text) for rule, data in zip(task['instruction_id_list'], task['kwargs'], strict=True)]
        before = saved['final']
        after = dict(digest=digest(text.encode()), checks=len(checks), passed=sum(checks),
                     all=all(checks) and not item['clipped'], clipped=item['clipped'])
        old_text = json.loads(original)['final']['text']
        records.append(dict(key=key, original=before, fresh=after, repeated=row['again'],
                            previous=grade('writing', {}, old_text)['repeat'], repeat=grade('writing', {}, text)['repeat']))
    result = dict(total=len(examples), retries=len(records), stillRepeating=sum(r['repeated'] for r in records))
    for part in ('original', 'fresh'):
        result[part] = {k: sum(r[part][k] for r in records) for k in ('checks','passed','all','clipped')}
    return dict(study=manifest['source'], code=manifest['code'], summary=result, rows=records)

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', type=Path, default=Path('runtime/field-inputs/ifeval'))
    parser.add_argument('--prior', action='store_true')
    parser.add_argument('--work', type=Path, required=True)
    parser.add_argument('--restarts', action='store_true', help='Evaluate the optional fresh drafts separately.')
    args = parser.parse_args()
    os.umask(0o077)
    if args.restarts:
        report = restarts(split(args.input, args.prior), args.work)
        (args.work/'restart-report.json').write_text(json.dumps(report, indent=2))
        print(json.dumps(report['summary']))
        raise SystemExit(0)
    report = evaluate(split(args.input, args.prior), args.work)
    (args.work/'length-report.json').write_text(json.dumps(report, indent=2))
    print(json.dumps(report['results']))
