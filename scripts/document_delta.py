"""Verify paired document results and summarize exact matches. No model required.
SPDX-License-Identifier: MIT
"""
from pathlib import Path
from statistics import mean
import json
import random
import re

from document_check import BASE, ENGINES, FIELDS, FILES, LOCAL, NATIVE, SHARED, SPAN, tally
from span_reader import MIN_MARGIN, PROFILES

DOCS=Path(__file__).resolve().parents[1]/'docs'
PRIOR='spyrm-0.27'
ORDER=[PRIOR,NATIVE,SHARED,LOCAL,SPAN]


def check(value):
    if not value:
        raise ValueError('Inconsistent paired document records.')


def pairs(report, prior):
    check(report['format']==1 and report['model']==prior['base']==BASE)
    check(report['reader']==PROFILES['md']['pins']['model.safetensors'][1])
    check(report['pythia']=='1.9.0' and report['validation']==FILES['validation'][1])
    check(report['margin']==MIN_MARGIN and prior['version']=='0.27.0')
    check(report['totals']==tally(report['records']))
    for r,p in zip(report['records'],prior['records'],strict=True):
        check(r['questionSha256']==p['questionSha256'] and r['missing'] is p['missing'] and r['lang']==p['lang'])
        check(all(re.fullmatch('[0-9a-f]{64}',s) for s in (r['questionSha256'],r['promptSha256'],p['promptSha256'])))
        values={**r['results'],PRIOR:p['result']}
        for v in values.values():
            check(set(v)==({'answered'} if r['missing'] else set(FIELDS)) and all(type(flag) is bool for flag in v.values()))
            if not r['missing']:
                check(not v['exactWithSource'] or v['exact'] and v['citedFile'] and v['answered'])
                check(not v['citedAnswer'] or v['contains'] and v['citedFile'] and v['answered'])
        yield r['lang'],r['missing'],values


def summary(rows):
    return {name:dict(exact=sum(v[name]['exactWithSource'] for _,missing,v in rows if not missing),
                      cited=sum(v[name]['citedAnswer'] for _,missing,v in rows if not missing),
                      answered=sum(v[name]['answered'] for _,missing,v in rows if not missing),
                      unsupported=sum(v[name]['answered'] for _,missing,v in rows if missing)) for name in ORDER}


def interval(rows,engine,baseline,field='exactWithSource'):
    """Resample matched questions within each language, not independent arms."""
    rng=random.Random(90210)
    groups={}
    for lang,missing,v in rows:
        if missing==(field=='answered'):
            groups.setdefault(lang,[]).append(int(v[engine][field])-int(v[baseline][field]))
    n=sum(map(len,groups.values()))
    diffs=sorted(100*sum(sum(rng.choices(g,k=len(g))) for g in groups.values())/n for _ in range(10000))
    return [round(x,2) for x in [100*mean(z for g in groups.values() for z in g),diffs[249],diffs[9749]]]


if __name__=='__main__':
    load=lambda s:json.loads((DOCS/(s+'.json')).read_text(encoding='utf8'))
    rows=list(pairs(load('document-check'),load('document-27')))
    for name,result in summary(rows).items():
        print(name,result)
    for current,control in [(LOCAL,PRIOR),(LOCAL,SHARED),(SPAN,PRIOR),(SPAN,NATIVE)]:
        print(current,'vs',control,'exact pp',interval(rows,current,control),
              'removed pp',interval(rows,current,control,'answered'))
