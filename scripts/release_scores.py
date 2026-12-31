"""Second native decoder study on the SAME prompts, without transferring prose losses."""
import hashlib
import random
import re

from release_native import ROOT,VERSION,COMMIT,TASKS,TESTS,DEFAULT,digest,need,read,records,source_for
import field_benchmark as fb
from field_scores import grade,REV

FIELD=ROOT/'public'/'field-benchmark.json'
ORIGINAL='b1535a69c954934540eb563b55c72795b514c2c368e1d2aaac324d9ef8f30635'
SIZES={'writing':24,'brief':48,'math':64,'external':24,'dialogue':16}

def reference(path=FIELD):
    need(fb.sha(path)==ORIGINAL,'Expected the unmodified Spyrm and Pythia 1.3.1 reference.')
    result=read(path)
    need(result['pythia']==REV and result['model']==fb.MODEL and result['seeds']==list(fb.SEEDS))
    runs={(r['task'],r['engine'],r['seed']):r for r in result['results']}
    need(len(runs)==30)
    return dict(source=ORIGINAL,runs=runs)

def metric(task):
    return {'math':'number','writing':'prose','dialogue':'prose'}.get(task,'exact')

def grade_cases(task,rows,answers):
    need(len(rows)==len(answers) and len(rows)>0)
    def one(row,answer):
        ident='ifeval-'+str(row['key']) if task=='external' else row['key']
        return dict(id=ident,hash=hashlib.sha256(answer.strip().encode()).hexdigest(),**grade(task,row,answer))
    return [one(row,value) for row,value in zip(rows,answers,strict=True)]

def paired(task,left,right):
    """Paired difference of pass rates, not a model-wide preference."""
    key=metric(task)
    need(len(left)==len(right)==2,'Two paired seeds required.')
    ids=[r['id'] for r in left[0]['cases']]
    need(len(ids)==len(set(ids))>0)
    clusters={}
    wins=losses=0
    for a,b in zip(left,right,strict=True):
        for v in a,b:need([r['id'] for r in v['cases']]==ids,'Misaligned trials.')
        for x,y in zip(a['cases'],b['cases'],strict=True):
            group=x['id'].rsplit('-',1)[0] if task=='brief' else x['id']
            d=int(x[key])-int(y[key])
            wins+=d==1
            losses+=d==-1
            clusters.setdefault(group,[]).append(d)
    size=4 if task=='brief' else 2
    need(all(len(block)==size for block in clusters.values()))
    blocks=[sum(block) for block in clusters.values()]
    n=len(blocks)*size
    rng=random.Random(23)
    ratios=sorted(sum(rng.choices(blocks,k=len(blocks)))/n for _ in range(5000))
    return dict(n=n,clusters=len(blocks),wins=wins,losses=losses,delta=(wins-losses)/n,low=ratios[125],high=ratios[4874])

def training(args,plan,source,seed):
    folder=args.work/source
    name='pythia-'+str(seed)
    rec=read(folder/(name+'.json'))
    settings=fb.RECIPE[source]
    inputs=plan['inputs'][source]
    labels=read(folder/'tokens.json')
    count=len((folder/'train.jsonl').read_text(encoding='utf8').splitlines())
    need(len(labels)==count+len((folder/'validation.jsonl').read_text(encoding='utf8').splitlines()))
    steps=count//settings['batch']
    target=dict(base=fb.MODEL,lessons=fb.lesson_hash(source),seed=seed,engine='pythia',task=source,
                steps=settings['epochs']*steps,recipe=settings,train=inputs['train.jsonl'],validation=inputs['validation.jsonl'])
    need(rec['meta']==target and rec['adapter']==fb.sha(folder/name/'adapter_model.safetensors'))
    log=read(folder/name/'train_log.json')
    best=min(log['log'],key=lambda v:v['val'])
    check=best if best['step'] else log['log'][-1]
    need(log['log'][-1]['step']==target['steps'] and check['step']==rec['selectedStep'])
    return rec

def score(args,data,plan,old,task,seed,repeat):
    meta,items,answers,raw=records(args,data,task,seed,repeat,plan['binary'])
    rows=data['external'] if task=='external' else items
    graded=grade_cases(task,rows,answers)
    need(len(graded)==SIZES[task])
    prior=old[task,'pythia',seed]
    baseline=old[task,'spyrm',seed]
    for rec in (prior,baseline):
        need(meta['limit']==rec['limit'] and [r['id'] for r in rec['cases']]==[r['id'] for r in graded])
    log=args.work/source_for(task)/f'{task}-native-{seed}-r{repeat}.log'
    tokens=[int(n) for n in re.findall(r'^\[(\d+) tokens,',log.read_text(encoding='utf8'),re.M)]
    need(len(tokens)==len(graded) and all(0<=n<=meta['limit'] for n in tokens),'Unexpected number of decoder logs.')
    for entry,n in zip(graded,tokens,strict=True):
        entry.update(generated=n,capped=n==meta['limit'])
    return dict(task=task,seed=seed,repeat=repeat,source=meta['source'],checkpoint=meta['checkpoint'],
        raw=raw,prompts=meta['prompts'],limit=meta['limit'],cases=graded,
        same=sum(r['hash']==q['hash'] for r,q in zip(graded,prior['cases'],strict=True)),
        passed=sum(int(r[metric(task)]) for r in graded),capped=tokens.count(meta['limit']))

def report(args,data,plan):
    old=reference()['runs']
    fits=[training(args,plan,src,s) for src in TASKS for s in fb.SEEDS]
    need(len(fits)==len({r['adapter'] for r in fits})==8)
    checkpoints={(r['meta']['task'],r['meta']['seed']):r['adapter'] for r in fits}
    runs=[]
    gaps={}
    for task in TESTS:
        sides={'spyrm':[old[task,'spyrm',s] for s in fb.SEEDS],
               'previous':[old[task,'pythia',s] for s in fb.SEEDS]}
        for rep in ('1',DEFAULT):
            rows=[score(args,data,plan,old,task,s,rep) for s in (0,*fb.SEEDS)]
            for r in rows:need(r['checkpoint']==(checkpoints[r['source'],r['seed']] if r['seed'] else fb.MODEL))
            runs.extend(rows)
            sides[rep]=rows[1:]
            print(task,rep,[(r['seed'],r['passed'],r['capped']) for r in rows])
        gaps[task]=dict(primary=paired(task,sides['spyrm'],sides['1']),
            loops=paired(task,sides['spyrm'],sides[DEFAULT]),
            version=paired(task,sides['1'],sides['previous']),
            penalty=paired(task,sides[DEFAULT],sides['1']),
            learning=paired(task,sides['1'],[runs[-6]]*2))
    need(len(runs)==30 and sum(len(r['cases']) for r in runs)==1056)
    return dict(format=1,version=VERSION,commit=COMMIT,model=fb.MODEL,reference=ORIGINAL,protocol=plan,
                fingerprint=digest(plan),questions=176,answers=1056,adapters=8,training=fits,results=runs,gaps=gaps)
