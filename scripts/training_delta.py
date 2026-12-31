"""Collect the paired Spyrm 0.27 controls. No raw command lines, files or logs.
SPDX-License-Identifier: MIT
"""
from pathlib import Path
from statistics import median
import json
import sys
import math
import cpu_check as cpu
import gpu_check as gpu

ROOT=cpu.ROOT
DEVICES={'cpu':cpu.HEADER,'gpu':gpu.HEADER}
INFO=dict(format=1,version='0.27.0',against='0.28.0',baseSha256=cpu.BASE)


def collect(directory):
    doc=dict(**INFO)
    for device in DEVICES:
        records={}
        for task in cpu.TASKS:
            group=[]
            for seed in cpu.b.SEEDS:
                raw=cpu.read(directory/('previous-'+device)/task/('spyrm-'+str(seed)+'.json'))
                cpu.need(all(raw[k]==v for k,v in dict(task=task,engine='spyrm',version=INFO['version'],
                         device=device,seed=seed,baseSha256=cpu.BASE).items()),'Mismatched control')
                cpu.need(cpu.b.score(raw['predictions'],task)==raw['scores'],'Wrong score')
                group.append({k:raw[k] for k in ['seed','datasetSha256','trainSeconds','predictions']})
            records[task]=group
        doc[device]=records
    return doc


def compare(doc):
    cpu.need({k:v for k,v in doc.items() if k not in DEVICES}==INFO,'Unexpected controls')
    for device,header in DEVICES.items():
        current=cpu.read(ROOT/('public/'+device+'-check.json'))
        cpu.verify(current,header)
        for task,study in current['tasks'].items():
            old=doc[device][task]
            cpu.need([r['seed'] for r in old]==cpu.b.SEEDS,'Wrong seeds')
            changes=exact=0
            for r in old:
                p=r['predictions']
                cpu.need(r['datasetSha256']==study['datasetSha256'] and len(p)==24
                         and all(isinstance(x,str) and len(x)<=256 for x in p),'Different data')
                cpu.need(math.isfinite(r['trainSeconds']) and 0<r['trainSeconds']<600,'Invalid timing')
                exact+=cpu.b.score(p,task)['exact']
                changes+=sum(c['predictions']['spyrm'][str(r['seed'])]!=v for c,v in zip(study['cases'],p))
            previous=median(r['trainSeconds'] for r in old)
            result=study['summary']['spyrm']
            now=result['medianTrainSeconds']
            yield dict(device=device,task=task,before=previous,after=now,
                        savedPercent=round((previous-now)*100/previous,1),
                        oldExact=exact,newExact=result['exact'],changed=changes)


if __name__=='__main__':
    if len(sys.argv)>2:
        raise SystemExit('Usage: python3 -B scripts/training_delta.py [CONTROL_FOLDER]')
    if len(sys.argv)==2:
        evidence=collect(Path(sys.argv[1]))
        list(compare(evidence))
        print(json.dumps(evidence,indent=2))
    else:
        for entry in compare(cpu.read(ROOT/'public/previous-check.json')):
            print(entry)
