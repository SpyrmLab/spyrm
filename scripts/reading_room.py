"""Reproduce the public reading exercise using the private Members study.
Six original requests in nine languages. No histories or uploaded prompts.
SPDX-License-Identifier: MIT
"""
from hashlib import sha256
from pathlib import Path
import argparse
import json
import os
import subprocess
import unicodedata

from field_benchmark import GENERATE, MEMBERS, MIXED, MODEL, SEEDS, chat, save, sha
from field_predict import native, read_adapter
from field_scores import REV

LANGUAGES = ('en','es','fr','de','pt','ja','ko','zh','id')
ENGINES = ('spyrm','pythia')
LIMIT = 256
ROOT = Path(__file__).resolve().parents[1]
CARDS = ROOT/'scripts/reader_cards.json'
DIGEST = 'd2d36820e54dd52890ad7b07095fd8815d46e6946e5783d95c4613659600dc03'


def require(condition):
    if not condition:
        raise ValueError('Verify prompts, program versions and the paired Members study.')


def questions():
    require(sha(CARDS)==DIGEST)
    items = json.loads(CARDS.read_bytes())
    require(tuple(items)==MEMBERS)
    result = {}
    for member,group in items.items():
        require(tuple(group)==('task',*LANGUAGES))
        rows = []
        for lang in LANGUAGES:
            prompt = group[lang]
            require(prompt.strip()==prompt and prompt and '<|' not in prompt and '|>' not in prompt)
            rows.append(dict(member=member,task=group['task'],lang=lang,prompt=prompt,
                             chat=chat(group['task'],prompt)))
        result[member] = rows
    return result


def response(text):
    require(type(text) is str and len(text)<=8192 and
            all(c in '\t\r\n' or unicodedata.category(c) not in ('Cs','Cc') for c in text))
    return dict(text=text,hash=sha256(text.encode('utf8')).hexdigest())


def exercise(opts):
    deck = questions()
    require(sha(opts.base/'model.safetensors')==MODEL)
    require(subprocess.check_output([opts.pythia,'--version'],text=True,timeout=20).strip()=='pythia 1.3.1')
    fine = json.loads(opts.members.read_bytes())
    require(fine['pythia']==REV and fine['model']==MODEL and fine['train']==MIXED and
            fine['task']=='members' and fine['seeds']==list(SEEDS) and len(fine['training'])==24)
    signed = {(v['member'],v['engine'],v['seed']):v['checkpoint'] for v in fine['training']}
    verified = {}
    for name in deck:
        for seed in SEEDS:
            for engine in ENGINES:
                path,checksum = read_adapter(opts.work/name,name,engine,seed)
                key = (name,engine,seed)
                require(signed[key]==checksum)
                verified[key] = (path,checksum)
    note = dict(format='spyrm-reading-1',model=MODEL,pythia=REV,train=MIXED,questions=DIGEST,
                seeds=list(SEEDS),languages=list(LANGUAGES),limit=LIMIT)
    proof = dict(**note,decoder=sha(GENERATE),predict=sha(GENERATE.with_name('field_predict.py')),
                 script=sha(Path(__file__)),weights=sorted(signed.values()))
    print('Verified',len(verified),'checkpoints and',sum(map(len,deck.values())),'requests.',flush=True)
    if opts.plan:
        return
    opts.cache.mkdir(exist_ok=True,parents=True)
    manifest = opts.cache/'plan.json'
    if manifest.exists():
        require(json.loads(manifest.read_bytes())==proof)
    else:
        require(not any(opts.cache.iterdir()))
        save(manifest,proof)
    output = []
    for name,rows in deck.items():
        folder = opts.cache/name
        folder.mkdir(exist_ok=True)
        for seed in SEEDS:
            per_engine = {}
            for engine in (ENGINES if seed==42 else reversed(ENGINES)):
                path,checksum = verified[name,engine,seed]
                answers = native(opts,folder,'room',name,engine,seed,['--adapter',path],checksum,LIMIT,
                                 [r['chat'] for r in rows],[r['lang'] for r in rows])
                per_engine[engine] = dict(checkpoint=checksum,answers=[response(a) for a in answers])
            output.append(dict(member=name,seed=seed,**per_engine))
    target = opts.cache/'reading.json'
    public = dict(**note,runs=output)
    if target.exists():
        require(json.loads(target.read_bytes())==public)
    else:
        save(target,public)
    print('Review every response locally before using the export.',flush=True)


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--work',type=Path,required=True)
    parser.add_argument('--cache',type=Path,required=True)
    parser.add_argument('--members',type=Path,default=ROOT/'public/members-benchmark.json')
    parser.add_argument('--base',type=Path,default=ROOT/'runtime/qwen2.5')
    parser.add_argument('--pythia',default='pythia')
    parser.add_argument('--plan',action='store_true')
    options = parser.parse_args()
    options.extended = False
    os.umask(0o077)
    os.environ.update(HF_HUB_OFFLINE='1',PYTHONDONTWRITEBYTECODE='1',TOKENIZERS_PARALLELISM='false')
    exercise(options)
