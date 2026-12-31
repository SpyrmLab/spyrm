"""Paired replay of ordered JSON on previously unused MoMA records.
Run after the field setup. Keep raw input, drafts and caches private.
SPDX-License-Identifier: MIT
"""
from hashlib import sha256
from importlib.metadata import version
from pathlib import Path
import argparse
import json
import math
import os
import random
import subprocess
import sys

from field_benchmark import MODEL, GENERATE, call, lines, save, sha
from generate import unique
from world_data import RAW, SYSTEM, museum

FIRST = 1024
SIZE = 216
LIMIT = 128
FIELDS = ('Title','Artist','Date','Medium','Classification')
ORDERS = ((0,1,2),(2,0,3),(4,2,1))
MODES = ('direct','guided')
RULES = {
    'en':('Make a JSON record for this work. Preserve the original spelling.', 'work artist year medium category'),
    'es':('Crea una ficha JSON de esta obra. Conserva la ortografía original.', 'obra artista año técnica categoría'),
    'fr':('Crée une fiche JSON pour cette œuvre. Conserve l’orthographe originale.', 'œuvre artiste année technique catégorie'),
    'de':('Erstelle einen JSON-Eintrag für dieses Werk. Behalte die Schreibweise bei.', 'Werk Künstler Jahr Technik Kategorie'),
    'pt':('Crie uma ficha JSON para esta obra. Mantenha a grafia original.', 'obra artista ano técnica categoria'),
    'ja':('この作品の情報を元の表記のままJSONにまとめてください。', '作品 作者 制作年 技法 分類'),
    'ko':('작품 정보를 JSON으로 정리하세요. 원문의 표기를 유지하세요.', '작품 작가 제작연도 재료 분류'),
    'zh':('请将作品信息整理为 JSON，保留原文拼写。', '作品 艺术家 年份 材料 分类'),
    'id':('Buat entri JSON untuk karya ini. Pertahankan ejaan aslinya.', 'karya seniman tahun medium kategori')
}


def require(flag):
    if not flag:
        raise ValueError('Verify the original inputs, decoder and output rows.')


def reject(_):
    raise ValueError('Non-finite number.')


def grade(expected,text,tokens):
    require(type(tokens) is int and 0<=tokens<=LIMIT and isinstance(text,str))
    try:
        parsed=json.loads(text,object_pairs_hook=unique,parse_constant=reject)
        valid=isinstance(parsed,dict)
    except (ValueError,RecursionError):
        valid=False
    def type_ok(key):
        if not valid or key not in parsed:
            return False
        v=parsed[key]
        if isinstance(expected[key],str):
            return isinstance(v,str)
        return type(v) is int or type(v) is float and math.isfinite(v)
    shape=valid and list(parsed)==list(expected) and all(type_ok(k) for k in expected)
    copied=sum(type_ok(k) and parsed[k]==v for k,v in expected.items())
    return dict(valid=valid,shape=shape,copied=copied,exact=shape and copied==len(expected),
                clipped=tokens==LIMIT,tokens=tokens,hash=sha256(text.encode()).hexdigest())


def cards(root):
    require(sha(root/'art.csv')==RAW['art.csv'][2])
    # The first 356 records cover all earlier museum tasks. The upstream
    # sampler excludes normalized artist/title repeats across the whole set.
    original=list(museum(root,FIRST+SIZE))[2*FIRST::2]
    require(len(original)==len({r['key'].split('-')[1] for r in original})==SIZE)
    specs=[]
    answers=[]
    for i,row in enumerate(original):
        record=row['question'].split('\n\n',1)[0]
        fields=dict(line.split(': ',1) for line in record.splitlines())
        require(tuple(fields)==FIELDS)
        code=list(RULES)[i%len(RULES)]
        brief,names=RULES[code]
        variant=(i//len(RULES))%len(ORDERS)
        cols=ORDERS[variant]
        keys=[names.split()[c] for c in cols]
        labels=[FIELDS[c] for c in cols]
        specs.append({'text':record+'\n\n'+brief,'keys':keys,'from':labels})
        target={k:int(fields[v]) if v=='Date' else fields[v] for k,v in zip(keys,labels,strict=True)}
        answers.append(dict(key=row['key'].rsplit('-',1)[0],lang=code,order=variant,expected=target))
    value=json.dumps(dict(system=SYSTEM['brief'],inputs=specs),ensure_ascii=False).encode()
    proc=subprocess.run(['node',Path(__file__).with_name('object-prompts.mjs')],input=value,
                        capture_output=True,timeout=60,check=True)
    prompts=json.loads(proc.stdout)
    def kind(v):
        if type(v) is int:
            return 'number'
        # A numeric-looking title (e.g. "20") is unconstrained in Studio.
        # It must still keep its string type to earn exact credit.
        if v.isascii() and v.isdigit() and str(int(v))==v and int(v)<2**53:
            return 'value'
        return 'string'
    for item,answer in zip(prompts,answers,strict=True):
        require(list(item)==['prompt','columns'] and item['columns']==[
            dict(key=k,type=kind(v)) for k,v in answer['expected'].items()])
    return prompts,answers


def summary(records):
    return dict(n=len(records),**{k:sum(o[k] for o in records) for k in
                ('valid','shape','copied','exact','clipped','tokens')})


def compare(cases):
    rows=[]
    for c in cases:
        a,b=c['direct'],c['guided']
        rows.append((c['lang'],int(b['exact'])-int(a['exact'])))
    # Within each language the same record always stays paired.
    rng=random.Random(29)
    groups=[[delta for lang,delta in rows if lang==code] for code in RULES]
    data=sorted(sum(sum(rng.choices(g,k=len(g))) for g in groups)/len(rows) for _ in range(5000))
    return dict(gained=sum(v==1 for _,v in rows),lost=sum(v==-1 for _,v in rows),
                low=round(data[125],7),high=round(data[4875],7),
                delta=round(sum(v for _,v in rows)/len(rows),7))


def batch(opts,mode,part,rows):
    name=opts.work/f'{mode}-{part:03}'
    prompts=name.with_suffix('.jsonl')
    guide=mode=='guided'
    lines(prompts,rows if guide else [dict(prompt=r['prompt']) for r in rows])
    output=name.with_suffix('.json')
    if not output.exists():
        script=GENERATE.with_name('structure.py') if guide else GENERATE
        raw=call([sys.executable,'-B',script,'predict','--base',opts.base,'--prompts',prompts,
                  '--device',opts.device,'--max-tokens',LIMIT],name.with_suffix('.log'),timeout=1800)
        result=json.loads(raw.strip().splitlines()[-1])
        require(result.get('kind')=='done' and not result.get('trimmed') and
                result.get('structured',False) is guide)
        save(output,dict(digest=sha(prompts),guided=guide,answers=result['predictions'],tokens=result['tokens']))
    done=json.loads(output.read_bytes())
    require(done['digest']==sha(prompts) and done['guided'] is guide and
            len(done['answers'])==len(done['tokens'])==len(rows))
    return list(zip(done['answers'],done['tokens'],strict=True))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--raw',type=Path,default=Path('runtime/field-inputs'))
    parser.add_argument('--work',type=Path,required=True)
    parser.add_argument('--base',type=Path,default=Path('runtime/qwen2.5'))
    parser.add_argument('--device',choices=['gpu','cpu'],default='cpu')
    parser.add_argument('--plan',action='store_true')
    opts=parser.parse_args()
    os.umask(0o077)
    os.environ.update(HF_HUB_OFFLINE='1',TOKENIZERS_PARALLELISM='false')
    require(sha(opts.base/'model.safetensors')==MODEL and version('llguidance')=='1.11.0')
    inputs,labels=cards(opts.raw)
    fingerprint=sha256(json.dumps([inputs,labels],ensure_ascii=False).encode()).hexdigest()
    require(fingerprint=='132a2b5d7e14b12324db090a9de733f824c7e502b59cbfb6bb19148aecff7344')
    print('Verified',len(inputs),'unique museum records.',fingerprint,flush=True)
    if opts.plan:
        return
    opts.work.mkdir(exist_ok=True,parents=True)
    scripts=['scripts/'+k for k in ('generate.py','structure.py','object_study.py','object-prompts.mjs','world_data.py')]
    scripts.extend(['compose.mjs','engine/draft.mjs','engine/field-lessons.mjs'])
    meta=dict(format='spyrm-objects-1',model=MODEL,device=opts.device,limit=LIMIT,course=fingerprint,
              source=RAW['art.csv'][2],llguidance=version('llguidance'),
              code={k:sha(GENERATE.parent.parent/k) for k in scripts})
    manifest=opts.work/'model.json'
    if manifest.exists():
        require(json.loads(manifest.read_bytes())==meta)
    else:
        require(not any(opts.work.iterdir()))
        save(manifest,meta)
    cases=[]
    for n,i in enumerate(range(0,SIZE,24)):
        part=inputs[i:i+24]
        out={mode:batch(opts,mode,n,part) for mode in (MODES if n%2==0 else MODES[::-1])}
        for j,item in enumerate(labels[i:i+24]):
            cases.append(dict(key=item['key'],lang=item['lang'],order=item['order'],
                              **{m:grade(item['expected'],*out[m][j]) for m in MODES}))
        print(len(cases),SIZE,flush=True)
    def describe(group):
        return {mode:summary([r[mode] for r in group]) for mode in MODES}
    report=dict(meta=meta,summary=describe(cases),paired=compare(cases),
                languages={lang:describe([r for r in cases if r['lang']==lang]) for lang in RULES},cases=cases)
    save(opts.work/'report.json',report)
    print(report['summary'],report['paired'])


if __name__=='__main__':
    main()
