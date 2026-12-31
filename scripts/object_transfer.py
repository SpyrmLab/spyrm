
"""Replay Transfer adapters on a new set of mapped fields.
Report ordinary CPU generation and common constrained decoding separately.
No fitting or selection occurs in this study.
SPDX-License-Identifier: MIT
"""
import argparse
from hashlib import sha256
from importlib.metadata import version
import json
import os
from pathlib import Path
import random
import subprocess
import sys
import tempfile

from field_benchmark import GENERATE, MODEL, SEEDS, call, lines, save, sha
from field_predict import native, read_adapter
from field_scores import convert, ENGINES, REV
from object_study import cards, grade, LIMIT, require, RULES, SIZE

ROOT = GENERATE.parents[1]
COURSE = '132a2b5d7e14b12324db090a9de733f824c7e502b59cbfb6bb19148aecff7344'
METRICS = ('valid','shape','copied','exact')


def quality(target,answer):
    # The native CLI exposes text. Never infer decoding length by re-tokenizing.
    item = grade(target,answer,0)
    return {k:item[k] for k in (*METRICS,'hash')}


def paired(left,right):
    """Resample records within each language, retaining all seeds together."""
    require(len(left)==len(right)>0 and bool(left[0]))
    ids = [(case['key'],case['lang']) for case in left[0]]
    require(len(ids)==len({k for k,_ in ids}))
    for rows in left+right:
        require(ids==[(r['key'],r['lang']) for r in rows] and all(type(r['exact']) is bool for r in rows))
    deltas = [[int(x['exact'])-int(y['exact']) for x,y in zip(a,b,strict=True)] for a,b in zip(left,right,strict=True)]
    labels = sorted(set(lang for _,lang in ids))
    groups = [[sum(d[i] for d in deltas) for i,(_,lang) in enumerate(ids) if lang==code] for code in labels]
    total = len(ids)*len(left)
    rng = random.Random(31)
    boot = sorted(sum(sum(rng.choices(g,k=len(g))) for g in groups)/total for _ in range(5000))
    return dict(n=total,works=len(ids),wins=sum(d.count(1) for d in deltas),losses=sum(d.count(-1) for d in deltas),
                delta=round(sum(map(sum,deltas))/total,7),low=round(boot[125],7),high=round(boot[4875],7))


def replay(opts,folder,adapter,items,guided):
    name = 'guided' if guided else 'verify'
    result = []
    path = GENERATE.with_name('structure.py') if guided else GENERATE
    for i in range(0,len(items),24):
        rows = items[i:i+24]
        dest = folder/f'{name}-{i:03}.json'
        prompts = dest.with_suffix('.jsonl')
        lines(prompts,rows if guided else [dict(prompt=r['prompt']) for r in rows])
        if not dest.exists():
            raw = call([sys.executable,'-B',path,'predict','--base',opts.base,'--adapter',adapter,
                        '--prompts',prompts,'--device','cpu','--max-tokens',LIMIT],
                       dest.with_suffix('.log'),timeout=1800)
            done = json.loads(raw.strip().splitlines()[-1])
            require(done['kind']=='done' and not done['trimmed'] and done.get('structured',False) is guided)
            save(dest,dict(digest=sha(prompts),answers=done['predictions'],guided=guided))
        info = json.loads(dest.read_bytes())
        require(info['digest']==sha(prompts) and info['guided'] is guided and len(info['answers'])==len(rows))
        result.extend(info['answers'])
    return result


def collect(opts,settings,rows,labels):
    runs = []
    for engine,seed,path,digest in settings:
        folder = opts.work/f'{engine}-{seed}'
        folder.mkdir(exist_ok=True)
        direct = native(opts,folder,'fields','brief',engine,seed,['--adapter',path] if path else [],
                        digest,LIMIT,[r['prompt'] for r in rows],[r['key'] for r in labels])
        record = dict(engine=engine,seed=seed,adapter=digest)
        def score(answers):
            return [dict(key=l['key'],lang=l['lang'],**quality(l['expected'],s))
                    for l,s in zip(labels,answers,strict=True)]
        record['native'] = score(direct)
        if seed:
            with tempfile.TemporaryDirectory(dir=opts.work) as tmp:
                if engine=='pythia':
                    convert(path,Path(tmp),opts.base)
                    path = Path(tmp)
                    indices = list(range(0,SIZE,9))
                    # Balance language and key order in the 24 conversion checks.
                    indices = [i+(n%9) for n,i in enumerate(indices)]
                    verify = replay(opts,folder,path,[rows[i] for i in indices],False)
                    match = [v.strip()==direct[i].strip() for v,i in zip(verify,indices,strict=True)]
                    record['parity'] = dict(checked=len(match),matched=sum(match))
                    require(all(match))
                record['guided'] = score(replay(opts,folder,path,rows,True))
        for mode in ('native','guided'):
            if mode in record:
                print(engine,seed,mode,counts(record[mode]),flush=True)
        runs.append(record)
    return runs


def counts(cases):
    return dict(n=len(cases),**{k:sum(r[k] for r in cases) for k in METRICS})


def report(runs):
    by = {(r['engine'],r['seed']):r for r in runs}
    require(len(by)==len(runs)==6)
    for record in runs:
        modes = [m for m in ('native','guided') if m in record]
        record['stats'] = {m:counts(record[m]) for m in modes}
        record['languages'] = {c:{m:counts([r for r in record[m] if r['lang']==c]) for m in modes} for c in RULES}
    def get(engine,mode,seeds=SEEDS):
        return [by[engine,s][mode] for s in seeds]
    comparisons = {m:paired(get('spyrm',m),get('pythia',m)) for m in ('native','guided')}
    comparisons['base'] = paired(get('spyrm','native',[0]),get('pythia','native',[0]))
    for engine in ENGINES:
        comparisons[engine+'Gain'] = paired(get(engine,'guided'),get(engine,'native'))
    return dict(runs=runs,comparisons=comparisons)


def main(opts):
    os.umask(0o077)
    os.environ.update(HF_HUB_OFFLINE='1',TOKENIZERS_PARALLELISM='false')
    need = ['scripts/'+f for f in ('field_predict.py','field_scores.py','object_transfer.py','object_study.py',
            'object-prompts.mjs','generate.py','structure.py','world_data.py')]
    need.extend(['compose.mjs','engine/draft.mjs','engine/field-lessons.mjs'])
    require(sha(opts.base/'model.safetensors')==MODEL and version('llguidance')=='1.11.0')
    require(subprocess.check_output([opts.pythia,'--version'],text=True).strip()=='pythia 1.3.1')
    data = json.loads(opts.reference.read_bytes())
    require(data['model']==MODEL and data['pythia']==REV)
    signed = {(r['engine'],r['seed']):r['checkpoint'] for r in data['results'] if r['task']=='brief'}
    rows,labels = cards(opts.raw)
    require(sha256(json.dumps([rows,labels],ensure_ascii=False).encode()).hexdigest()==COURSE)
    settings = []
    for seed in (0,*SEEDS):
        for engine in ENGINES:
            path,digest = read_adapter(opts.transfer/'brief','brief',engine,seed,True)
            require(digest==signed[engine,seed])
            settings.append((engine,seed,path,digest))
    meta = dict(format='spyrm-field-transfer-1',pythia=REV,model=MODEL,course=COURSE,
                llguidance=version('llguidance'),seeds=list(SEEDS),limit=LIMIT,device='cpu',
                reference=sha(opts.reference),code={k:sha(ROOT/k) for k in need},adapters=[r[-1] for r in settings])
    print('Verified 4 Transfer adapters and',len(labels),'additional works.',flush=True)
    if opts.plan:
        return
    opts.work.mkdir(exist_ok=True,parents=True)
    manifest = opts.work/'manifest.json'
    if manifest.exists():
        require(json.loads(manifest.read_bytes())==meta)
    else:
        require(not any(opts.work.iterdir()))
        save(manifest,meta)
    opts.extended = True
    runs = collect(opts,settings,rows,labels)
    result = report(runs)
    save(opts.work/'report.json',dict(meta=meta,**result))
    print(result['comparisons'])


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--work',type=Path,required=True)
    parser.add_argument('--transfer',type=Path,required=True)
    parser.add_argument('--reference',type=Path,default=ROOT/'public/transfer-benchmark.json')
    parser.add_argument('--raw',type=Path,default=ROOT/'runtime/field-inputs')
    parser.add_argument('--base',type=Path,default=ROOT/'runtime/qwen2.5')
    parser.add_argument('--pythia',default='pythia')
    parser.add_argument('--plan',action='store_true')
    main(parser.parse_args())
