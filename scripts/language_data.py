"""Build the optional nine-language study from a pinned Aya training shard.

Source and upstream terms: https://huggingface.co/datasets/CohereLabs/aya_dataset
Cohere Labs and Aya community contributors, Apache-2.0. The selection and
split below are specific to Spyrm. No personal annotations are used.
SPDX-License-Identifier: MIT
"""
from pathlib import Path
from hashlib import sha256
import argparse
import json
import os
import re
import unicodedata

URL = 'https://huggingface.co/datasets/CohereLabs/aya_dataset/resolve/f9ea04583f02a8f86404ff6c58bf75fe637df8a2/data/train-00000-of-00001.parquet'
SHARD = '51baa85043b569ba117f41516b32d1b0e4e2647fb203a08933f98a556fb1fb06'
DIGEST = '9676a8d7be21d1823ad31220dc282ae752222827e41943f684ad6df85d3b57ec'
LANG = dict(en='eng', es='spa', fr='fra', de='deu', pt='por', ja='jpn', ko='kor', zh='zho', id='ind')
# Zero-based positions in the original shard in fixed order within each language.
PICKS = {
    'en': (
        '15733 136862 20407 82033 59409 42703 201836 19396 58600 35170 46228 35834 97108 148181'
        ' 104122 1792 197211 67849 201231 45928 165198 106423 89717 171867 50176 23259 31784 73083'
        ' 75174 195622 95575 107614 199928 38381 62312 198349 62973 112276 83608 161550'
    ),
    'es': (
        '66167 106641 55017 11483 83623 143679 28849 10821 94967 181366 159401 104253 201245 94150'
        ' 158870 64356 119948 150912 182838 118298 186688 140394 46965 20401 54136 164424 72956'
        ' 33387 66271 49249 50379 15320 167587 13684 118884 11823 20348 24041 165305 88725'
    ),
    'fr': (
        '51598 144176 24371 80951 54630 76852 17325 39832 53029 12866 140179 80084 49030 125300'
        ' 127166 86694 189049 3649 3859 53485 154789 12180 79387 180054 147718 102899 98212 18796'
        ' 191561 88884 151100 182716 121972 132545 53481 22505 142922 103207 13076 70770'
    ),
    'de': (
        '57684 65204 189363 61837 87248 146542 48512 114009 46667 121820 42345 161153 15181 55428'
        ' 39038 96773 145551 59197 110716 149160 71560 72674 72048 136510 55408 141681 111673 139040'
        ' 53847 118737 75985 116322 82091 184756 78215 147380 129476 57262 149002 167026'
    ),
    'pt': (
        '78565 89748 79885 39306 67397 90244 57052 121238 165805 193234 32373 148024 175755 118995'
        ' 127950 72309 130950 22784 179527 192329 121273 148071 92432 18222 84463 136350 195922'
        ' 126460 83587 193876 161013 19472 148688 153728 68857 37230 102865 166375 68961 6611'
    ),
    'ja': (
        '101163 84762 75476 30541 75433 141670 39387 12416 70191 158366 118451 508 183603 60676'
        ' 179627 6776 169388 19134 100588 32871 27767 89631 18681 10014 54035 69281 196927 70975'
        ' 40953 164918 27749 190500 167056 128763 201290 72093 182238 160016 35859 50029'
    ),
    'ko': (
        '58130 59967 68906 31792 47177 57330 145566 179028 59604 5111 23545 36861 181387 96492'
        ' 58842 6917 151714 75235 104976 29834 152531 160648 120401 20144 131909 184203 157000'
        ' 152924 67840 80847 143908 93746 53504 117591 94923 59139 102652 80390 172203 11694'
    ),
    'zh': (
        '138179 1712 159961 4898 201595 81556 167338 131799 25949 190067 129984 8035 173961 1790'
        ' 176972 38952 130821 155985 63619 33351 138768 22434 75746 26886 200720 101542 127889'
        ' 104642 72650 3411 110542 114354 118341 144589 177951 182291 150230 25764 185775 177170'
    ),
    'id': (
        '67187 6909 24752 133310 102131 127120 298 33428 128017 130458 7046 159371 193323 125878'
        ' 99076 1339 119209 43898 30847 191281 177740 109921 91890 183503 148418 93769 26056 21672'
        ' 38753 63912 58776 47339 47437 189396 113125 104310 75302 38543 8321 58868'
    ),
}


def need(condition, message='Verify the pinned Aya shard and course.'):
    if not condition:
        raise ValueError(message)


def positions():
    pos = {int(n): key for key in LANG for n in PICKS[key].split()}
    need(len(pos) == 360 and all(len(PICKS[k].split()) == 40 for k in LANG))
    return pos


def row_splits():
    cols = [[int(n) for n in PICKS[k].split()] for k in LANG]
    return {split: [cols[(j + 3*i) % 9][i] for i in range(first, stop) for j in range(9)]
            for split, first, stop in [('train', 0, 24), ('validation', 24, 28), ('test', 28, 40)]}


def collect(shard):
    import pyarrow.parquet as pq
    need(not shard.is_symlink() and shard.is_file() and shard.stat().st_size == 137195800)
    with shard.open('rb') as f:
        h = sha256()
        for block in iter(lambda: f.read(1024*1024), b''):
            h.update(block)
        need(h.hexdigest() == SHARD)
        f.seek(0)
        # Never load contributor IDs or join demographic data.
        fields = ['language_code', 'annotation_type', 'inputs', 'targets']
        table = pq.ParquetFile(f)
        chosen = positions()
        start = 0
        data = {}
        for batch in table.iter_batches(2048, columns=fields):
            stop = start + batch.num_rows
            for n, lang in chosen.items():
                if not start <= n < stop:
                    continue
                raw = batch.slice(n-start, 1).to_pylist()[0]
                kind = raw['annotation_type']
                need(raw['language_code'] == LANG[lang] and kind in ('original-annotations', 're-annotations'))
                q, a = (raw[k].replace('\u200b', '').strip() for k in ('inputs', 'targets'))
                need(q and a and not re.search(r'<\||\|>|\x00', q+a))
                data[n] = dict(key=f'aya-{n}', lang=lang, original=kind=='original-annotations',
                               question=q, answer=a)
            start = stop
    need(data.keys() == chosen.keys())
    return {key: [data[n] for n in ids] for key, ids in row_splits().items()}


def normalized(text):
    return re.sub(r'[\W_]+', '', unicodedata.normalize('NFKC', text).casefold())


def verify(raw):
    need(sha256(raw).hexdigest() == DIGEST)
    data = json.loads(raw)
    seen = set()
    for key, ids in row_splits().items():
        need([row['key'] for row in data[key]] == [f'aya-{n}' for n in ids])
        for row in data[key]:
            q = normalized(row['question'])
            need(q and q not in seen, 'Repeated multilingual prompt.')
            seen.add(q)
    return data


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('shard', type=Path)
    p.add_argument('out', type=Path)
    opts = p.parse_args()
    os.umask(0o077)
    data = collect(opts.shard)
    raw = (json.dumps(data, ensure_ascii=False, separators=(',', ':'))+'\n').encode()
    verify(raw)
    with opts.out.open('xb') as f:
        f.write(raw)
    print('Verified', {k:len(v) for k,v in data.items()}, DIGEST)
