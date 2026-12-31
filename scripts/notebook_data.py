"""An optional set of longer human writing assignments. SPDX-License-Identifier: MIT

Only row positions are shipped. All four source files are pinned. The host
keeps the 72 training records separate from 12 validation and 24 test rows.
See docs/writing-course.md for the selection, attributions and limitations.
"""
import gzip
from hashlib import sha256
import json
import re

from dialogue_data import INPUTS, dump, eligible
from language_data import LANG, SHARD, URL, normalized, positions
from world_data import RAW, read_lines

EXTRA = {
    'aya-train.parquet': (URL, 137195800, SHARD),
    'oasst2-train.parquet': (
        'https://huggingface.co/datasets/OpenAssistant/oasst2/resolve/'
        '179dd21fc55192153d94adb0e0ce8f69e222bf75/data/train-00000-of-00001-88ba0162028a73fc.parquet',
        63494018, '9638227b41b0a4fb69afa5d5c4b52e3fb6abfd56c9870d81bae32c9981e769b1')
}
PRACTICE = (101629, '69535922bb4150be839247a239312098d5cbf865b275fe04e9bde06bd80cd01c')
EXAM = (59266, '5e442dec635bad37191aa3fa3f49d60c5c5e8c395f3939e5e1b66a6c307d771f')

# Training, validation and test for each language, in that order. The
# OpenAssistant index locates a reply and we require its original root.
PICKS = {
    'en': """dolly-1187 dolly-2180 dolly-3947 dolly-10719 dolly-12734 dolly-13385 oasst-en-6388 oasst-en-22557 oasst-en-34716 oasst-en-36875 oasst-en-67161 oasst-en-80892 oasst-en-84683 aya-109235 oasst2-32226 oasst2-60737 oasst2-125413 oasst2-24690
        oasst2-281 oasst2-32136 oasst2-109578
        dolly-7389 oasst-en-22711 oasst-en-32545 oasst2-11012 oasst2-20459 oasst2-50607""",
    'es': """oasst-es-5704 oasst-es-7154 oasst-es-21919 oasst-es-33613 oasst-es-38961 oasst-es-39351 oasst-es-52394 oasst-es-78634 oasst-es-83625 oasst2-79380 oasst2-28801 aya-37000
        oasst2-51339 oasst2-123630
        oasst-es-9965 oasst-es-52775 oasst2-95745 oasst2-53176""",
    'fr': """aya-16919 oasst2-48865 oasst2-92382 oasst2-33192 oasst2-49205 aya-33172
        oasst2-30071
        aya-68875 aya-198479""",
    'de': """oasst2-51851 oasst2-69324 oasst2-26784 oasst2-94083 oasst2-42227 oasst2-80824
        oasst2-52954
        oasst2-79399 aya-101586""",
    'pt': """aya-37489 oasst2-15450 aya-110059 oasst2-80228 aya-131087 aya-119863
        aya-181729
        aya-81181 oasst2-114821""",
    'ja': """aya-23447 aya-38437 aya-87360 aya-91169 aya-103758 aya-194172
        aya-34404
        oasst2-90632 aya-36418""",
    'ko': """aya-54314 aya-81585 aya-83944 aya-124512 aya-76945 aya-179981
        aya-62601
        aya-2175 aya-55105""",
    'zh': """aya-137457 aya-163538 aya-18731 aya-25643 aya-176566 aya-77957
        aya-97625
        oasst2-71129 oasst2-120993""",
    'id': """aya-7580 aya-49053 aya-153595 aya-76678 aya-106876 aya-150403
        aya-43383
        aya-10178 aya-20540""",
}
BLOCKS = [('en', 'es', 'fr', 'de'), ('en', 'pt', 'ja', 'ko'), ('en', 'es', 'zh', 'id')]


def require(ok, why='Unexpected writing source.'):
    if not ok:
        raise ValueError(why)


def splits():
    out = {}
    per_lang = {k: iter(v.split()) for k, v in PICKS.items()}
    for name, count in [('train', 6), ('validation', 1), ('test', 2)]:
        out[name] = [(next(per_lang[lang]), lang) for part in BLOCKS
                     for _ in range(count) for lang in part]
    require(not any(next(it, None) for it in per_lang.values()))
    all_keys = {key for rows in out.values() for key, _ in rows}
    require(len(all_keys) == 108 and not all_keys.intersection('aya-'+str(k) for k in positions()))
    return out


def _selected(path, cols, positions):
    import pyarrow.parquet as pq
    offset = 0
    wanted = sorted(positions, reverse=True)
    for batch in pq.ParquetFile(path).iter_batches(batch_size=2048, columns=cols):
        end = offset + batch.num_rows
        while wanted and wanted[-1] < end:
            i = wanted.pop()
            yield i, batch.slice(i-offset, 1).to_pylist()[0]
        if not wanted:
            break
        offset = end


def _second_release(path, indices):
    # No user or demographic columns. Keep message IDs just long enough to
    # join selected replies with their parents.
    cols = ['message_id', 'parent_id', 'text', 'role', 'lang', 'review_result',
            'deleted', 'synthetic', 'model_name', 'rank', 'labels']
    chosen = dict(_selected(path, cols, indices))
    need = {r['parent_id'] for r in chosen.values()}
    import pyarrow.parquet as pq
    parents = {}
    n = 0
    for part in pq.ParquetFile(path).iter_batches(columns=['message_id']):
        for k in part.column(0).to_pylist():
            if k in need:
                parents[n] = k
            n += 1
    roots = {r['message_id']: r for _, r in _selected(path, cols, parents)}
    require(len(roots) == len(need) == len(indices))
    for i, reply in chosen.items():
        root = roots[reply['parent_id']]
        require(not root['parent_id'] and reply['lang'] == root['lang'] and reply['rank'] in (0, 1))
        for post, role in [(root, 'prompter'), (reply, 'assistant')]:
            meta = post['labels']
            require(not post['model_name'] and meta)
            post['labels'] = {k: {'value': v} for k, v in zip(meta['name'], meta['value'], strict=True)}
            require(eligible(post, role) and not post['labels'].get('violence', {}).get('value'))
        yield i, reply['lang'].split('-')[0], root['text'], reply['text']


def load_rows(raw):
    needed = {key: lang for group in splits().values() for key, lang in group}
    selected = {}
    for name, (_, size, digest) in {**EXTRA, 'dolly': RAW['dolly'], 'oasst.gz': INPUTS['oasst.gz']}.items():
        path = raw/name
        require(path.is_file() and not path.is_symlink() and path.stat().st_size == size,
                'Check local source '+name)
        h = sha256()
        with path.open('rb') as f:
            for chunk in iter(lambda: f.read(1024*1024), b''):
                h.update(chunk)
        require(h.hexdigest() == digest, 'Different source '+name)

    def take(key, lang, prompt, answer):
        require(key not in selected and needed.get(key) == lang)
        selected[key] = dict(key=key, lang=lang, question=prompt.replace('\u200b', '').strip(),
                             answer=answer.replace('\u200b', '').strip())

    for i, r in enumerate(read_lines(raw/'dolly')):
        key = 'dolly-'+str(i)
        if key in needed:
            require(r['category'] == 'creative_writing' and not r['context'])
            take(key, 'en', r['instruction'], r['response'])
    roots = {}
    with gzip.open(raw/'oasst.gz', 'rt', encoding='utf8') as f:
        for i, line in enumerate(f):
            r = json.loads(line)
            if not r.get('parent_id') and r['lang'] in ('en', 'es') and eligible(r, 'prompter'):
                roots[r['message_id']] = (r['lang'], r['text'])
            k = 'oasst-'+r['lang']+'-'+str(i)
            if k in needed:
                require(r.get('parent_id') in roots and r.get('rank') == 0 and eligible(r, 'assistant'))
                lang, question = roots.pop(r['parent_id'])
                require(lang == r['lang'])
                take(k, lang, question, r['text'])
    indices = [int(k[7:]) for k in needed if k.startswith('oasst2-')]
    for i, lang, prompt, answer in _second_release(raw/'oasst2-train.parquet', indices):
        take('oasst2-'+str(i), lang, prompt, answer)
    cols = ['language_code', 'annotation_type', 'inputs', 'targets']
    indices = [int(k[4:]) for k in needed if k.startswith('aya-')]
    for i, r in _selected(raw/'aya-train.parquet', cols, indices):
        key = 'aya-'+str(i)
        require(r['annotation_type'] in ('original-annotations', 're-annotations'))
        require(LANG[needed[key]] == r['language_code'])
        take(key, needed[key], r['inputs'], r['targets'])
    return selected


def notebooks(rows, existing):
    seen = set()

    def prior(x):
        if isinstance(x, list):
            for el in x:
                prior(el)
        elif isinstance(x, dict):
            for k, v in x.items():
                if k in ('question', 'prompt', 'input', 'answer', 'response', 'completion', 'target') and isinstance(v, str):
                    seen.add(normalized(v))
                else:
                    prior(v)

    for raw in existing:
        prior(json.loads(raw))
    course = {}
    for split, refs in splits().items():
        lesson = []
        for key, lang in refs:
            row = rows.get(key)
            require(row and set(row) == {'key', 'lang', 'question', 'answer'} and
                    row['key'] == key and row['lang'] == lang)
            for text in (row['question'], row['answer']):
                compact = normalized(text)
                require(compact and compact not in seen and not re.search(
                    r'<\||\|>|\x00|@|https?://|www\.|\b\d{6,}\b', text, re.I), 'Repeated or invalid record '+key)
                seen.add(compact)
            lesson.append(row)
        course[split] = lesson
    require(len(rows) == 108)
    return (dump(dict(format=1, train=course['train'])),
            dump(dict(format=1, validation=course['validation'], test=course['test'])))
