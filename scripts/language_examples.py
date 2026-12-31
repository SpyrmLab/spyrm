"""Read only three text fields from the pinned Aya training shard. SPDX-License-Identifier: MIT"""
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
import argparse, gzip, json, os, re, unicodedata
from dialogue_data import INPUTS
from language_data import LANG, SHARD, positions, normalized
from notebook_data import PICKS

# Reserve the separate 24-request bilingual Studio check.
ADDITIONAL={189096,79820,9536,85656,191059,55433,168428,60665,44458,131332,107216,110053,
            132486,150099,150727,167726,8510,97297,36667,147932,56348,131682,124020,118829}
CODES={**LANG,'it':'ita','nl':'nld','ms':'zsm','tl':'fil','tr':'tur','vi':'vie','ar':'arb',
       'ru':'rus','fi':'fin','pl':'pol','sv':'swe','hi':'hin'}
LATIN='de en es fr id pt it nl ms tl'.split()

def reserved():
    return set(positions()) | ADDITIONAL | {
        int(key[4:]) for part in PICKS.values() for key in part.split() if key.startswith('aya-')}

def clean(t):
    if not isinstance(t,str) or re.search(r'@|https?:|www[.]|[`<>{}|_\\]|[\x00-\x08]|[0-9]{5}',t,re.I):
        return None
    s=' '.join(unicodedata.normalize('NFC',t).split())
    if not 38<=len(s)<=1400 or sum(c.isalpha() for c in s)<33:
        return None
    return s[:400].strip()

def select(items,n):
    group=items[:n]
    if len(group)!=n or len(set(t[0] for t in group))!=n or len(set(normalized(t[2]) for t in group))!=n:
        raise ValueError('Expected distinct texts and source rows.')
    return group

def collect(path):
    import pyarrow.parquet as pq
    if path.is_symlink() or path.stat().st_size!=137195800 or sha256(path.read_bytes()).hexdigest()!=SHARD:
        raise ValueError('Check the Aya shard.')
    hold=reserved()
    codes={v:k for k,v in CODES.items()}
    pool=defaultdict(list)
    protected=set()
    start=0
    for cols in pq.ParquetFile(path).iter_batches(1024,columns=['inputs','targets']):
        a,b=cols.column(0).to_pylist(),cols.column(1).to_pylist()
        for i in range(start,start+len(a)):
            if i in hold:
                for t in (a[i-start],b[i-start]):
                    if s:=clean(t):protected.add(normalized(s))
        start+=len(a)
    i=-1
    for batch in pq.ParquetFile(path).iter_batches(1024,columns=['language_code','inputs','targets']):
        for r in batch.to_pylist():
            i+=1
            if i in hold or r['language_code'] not in codes:continue
            code=codes[r['language_code']]
            # A single sample per record prevents an answer training on its own question.
            text=clean(r['targets']) or clean(r['inputs'])
            if not text:continue
            value=normalized(text)
            if value in protected:continue
            protected.add(value)
            pool[code].append((i,code,text))
    return pool

def split(pool):
    groups={'train':[],'validation':[],'test':[]}
    for code in CODES:
        rows=sorted(pool[code],key=rank)
        train=124 if code in LATIN else 0
        selected=select(rows,train+60)
        groups['train']+=selected[:train]
        groups['validation']+=selected[train:train+24]
        groups['test']+=selected[train+24:]
    all_rows=[row for rows in groups.values() for row in rows]
    select(all_rows,len(all_rows))
    return groups

def rank(row):
    return sha256(('spyrm-23-strings-'+str(row[0])).encode()).digest()

def outside(path,groups):
    """One reviewed reply per tree from a separate collection, for reporting only."""
    _, size, digest = INPUTS['oasst.gz']
    if path.is_symlink() or path.stat().st_size!=size or sha256(path.read_bytes()).hexdigest()!=digest:
        raise ValueError('Check the OpenAssistant 1 file.')
    seen={normalized(row[2]) for rows in groups.values() for row in rows}
    trees=set()
    rows=[]
    with gzip.open(path,'rt',encoding='utf8') as f:
        for i,line in enumerate(f):
            row=json.loads(line)
            key=row.get('message_tree_id')
            code=row.get('lang')
            if not (key and key not in trees and code and row['role']=='assistant' and
                    row.get('review_result') is True and row.get('synthetic') is False and row.get('deleted') is False):
                continue
            text=clean(row.get('text'))
            if not text:continue
            norm=normalized(text)
            if norm in seen:continue
            seen.add(norm)
            trees.add(key)
            rows.append((i,code,text))
    return rows


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('shard',type=Path)
    p.add_argument('output',type=Path)
    p.add_argument('--counts',action='store_true')
    p.add_argument('--outside',type=Path,help='Optional second test, path to oasst.gz.')
    args=p.parse_args()
    os.umask(0o077)
    pool=collect(args.shard)
    if args.counts:
        print({k:len(pool[k]) for k in CODES})
    else:
        groups=split(pool)
        raw=(json.dumps(groups,ensure_ascii=False)+'\n').encode()
        if sha256(raw).hexdigest()!='2761ef639b3d1bc86555ec9a14a23f6716c99387c5c27159a4f7046c574cdf25':
            raise ValueError('Unexpected split, check Python version and source.')
        if args.outside:
            raw=(json.dumps(outside(args.outside,groups),ensure_ascii=False)+'\n').encode()
            groups={'outside':json.loads(raw)}
        print('Split',sha256(raw).hexdigest(),{k:len(v) for k,v in groups.items()})
        with args.output.open('xb') as f:f.write(raw)
