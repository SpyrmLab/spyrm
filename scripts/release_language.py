"""Reproduce two additional native Pythia 1.5 CPU comparisons. SPDX-License-Identifier: MIT"""
import argparse
import os
from pathlib import Path
import random
import re
import subprocess
from release_native import (fb, VERSION, COMMIT, DEFAULT, checked, command, digest, immutable,
                            need, read, read_adapter, resume)

# Training bytes, token masks, held-out prompts, order, steps and decoder settings.
# Binary and producer hashes vary by build. They remain part of every response cache key.
PINS = {'writing':'0c53ef581b89711f4f7b483f6becf4fbcd143e344cba8d238aa98aa635907516',
        'languages':'ca040ef98520a5757e083c25cf76b07f38310a867c22bfc31ca16deb89557933'}
LIMIT = {'languages':256, 'writing':896}

def config_id(plan):
    return digest({k:v for k,v in plan.items() if k not in ('binary','code')})

def counts(output, limit, total):
    items = [int(n) for n in re.findall(
        br'^\[(\d+) tokens, [\d.]+ tok/s, first after [\d.]+ s\]$', output, re.M)]
    need(len(items)==total and all(n<=limit for n in items), 'Decoder log and response count differ.')
    return items

def replay_metadata(plan, seed, repeat, checkpoint):
    need(seed in (0,*fb.SEEDS) and repeat in ('1', DEFAULT))
    return dict(plan=digest(plan),study=plan['study'],task=plan['task'],checkpoint=checkpoint,
                prompts=plan['questions'],limit=plan['limit'],seed=seed,repeat=repeat)

def grade(study, record, n):
    need(type(n) is int and 0<=n<=LIMIT[study])
    passed = record['both' if study=='writing' else 'matched']
    return dict(passed=passed, generated=n, **{k:record[k] for k in
                ('id','lang','hash','matched','loop','unknown')})

def gap(original, replay):
    # Paired bootstrap over requests, preserving both training seeds.
    keys = [r['id'] for r in original[0]['cases']]
    need(len(keys)==len(set(keys))>0)
    wins = losses = 0
    changes = [0]*len(keys)
    for a,b,seed in zip(original, replay, fb.SEEDS, strict=True):
        for arm in (a,b):
            need(arm['seed']==seed and [r['id'] for r in arm['cases']]==keys)
        for i,(x,y) in enumerate(zip(a['cases'],b['cases'],strict=True)):
            need(type(x['passed']) is type(y['passed']) is bool)
            delta = int(x['passed'])-int(y['passed'])
            changes[i] += delta
            wins += int(delta>0)
            losses += int(delta<0)
    n = 2*len(keys)
    rng = random.Random(23)
    draws = sorted(sum(rng.choices(changes,k=len(keys)))/n for _ in range(5000))
    return dict(clusters=len(keys),n=n,wins=wins,losses=losses,delta=(wins-losses)/n,
                low=draws[125],high=draws[4874])

def protocol(args, task, data, prompts, keys):
    def git(*parts):
        return subprocess.check_output(['git','-C',args.checkout,*parts],text=True,timeout=30).strip()
    need(git('rev-parse','HEAD')==COMMIT and not git('status','--porcelain','--untracked-files=no'))
    need(subprocess.check_output([args.pythia,'--version'],text=True,timeout=30).strip()=='pythia '+VERSION)
    need(fb.sha(args.base/'model.safetensors')==fb.MODEL)
    out = args.work
    out.mkdir(mode=0o700,parents=True,exist_ok=True)
    path = out/'plan.json'
    if not path.exists():
        need(not any(out.iterdir()), 'Choose a fresh directory for a new run.')
        need(args.action!='report')
        fb.prepare(args.base,args.pythia,out,task,data)
    labels = read(out/'tokens.json')
    files = {k:fb.sha(out/k) for k in ('train.jsonl','validation.jsonl','chat.jsonl','tokens.json')}
    inputs = dict(files=files,count=len(labels),target=sum(r['target'] for r in labels),
                  context=sum(r['context'] for r in labels))
    plan = dict(format=1,study=args.study,task=task,source=fb.lesson_hash(task),base=fb.MODEL,
                version=VERSION,commit=COMMIT,binary=fb.sha(args.pythia),inputs=inputs,
                steps=len(data['train'])//2,limit=LIMIT[args.study],settings=fb.recipe(False,task)[task],
                temperature=0,seeds=[0,*fb.SEEDS],repeat=['1',DEFAULT],questions=digest(prompts),
                keys=digest(keys))
    need(config_id(plan)==PINS[args.study], 'Unmatched prompt, training or decoding settings.')
    files = ['release_language.py','release_native.py','field_benchmark.py','field_predict.py',
             'writing_study.py','language_study.py']
    plan['code'] = {f:fb.sha(Path(__file__).with_name(f)) for f in files}
    immutable(path,plan)
    return plan

def responses(args, plan, seed, repeat, prompts, keys, run):
    adapter,ck = read_adapter(args.work,plan['task'],'pythia',seed)
    meta = replay_metadata(plan,seed,repeat,ck)
    name = f'cpu-{seed}-r{repeat}'
    path,log = args.work/(name+'.json'),args.work/(name+'.log')
    answers = resume(path,meta,keys)
    for prompt in prompts[len(answers):]:
        need(run, 'Finish generating all replies before scoring.')
        raw = fb.call(command(args.pythia,args.base,meta,adapter,prompt),log,timeout=600)
        answers.append(checked(raw,prompt))
        fb.save(path,dict(meta=meta,keys=keys,answers=answers))
    sizes = counts(log.read_bytes(),plan['limit'],len(keys))
    return ck,fb.sha(path),answers,sizes

def public_report(study, prior, plan, training, results):
    ref = read(prior)
    need(len(results)==6 and len(training)==2 and ref['base']==plan['base'] and
         ref['course']==plan['source'] and ref['alignment']==plan['inputs']['files']['tokens.json'])
    orig = []
    for seed in fb.SEEDS:
        r, = (r for r in ref['runs'] if r['engine']=='spyrm' and r['seed']==seed)
        orig.append(dict(seed=seed,cases=[grade(study,c,0) for c in r['cases']]))
    diffs = {p:gap(orig,[r for r in results if r['repeat']==p and r['seed']]) for p in plan['repeat']}
    return dict(format=1,study=study,reference=fb.sha(prior),protocol=config_id(plan),plan=digest(plan),
                version=VERSION,commit=COMMIT,base=fb.MODEL,binary=plan['binary'],source=plan['source'],
                inputs=plan['inputs']['files'],settings=plan['settings'],temperature=0,
                training=training,results=results,gaps=diffs)

def execute(args):
    args.pythia = args.checkout/'target/release/pythia'
    args.extended = False
    if args.study=='writing':
        from writing_study import label, material, TASK
        data = material(args.input)
        key = 'notebooks'
    else:
        from language_study import diagnostics as label, verify, TASK
        data = verify(args.input.read_bytes())
        key = 'languages'
    rows = data['test']
    keys = [r['key'] for r in rows]
    prompts = [fb.chat(TASK,r['question']) for r in rows]
    plan = protocol(args,TASK,data,prompts,keys)
    print('Verified',key,config_id(plan))
    if args.action=='align':
        return
    report = args.action=='report'
    training,results = [],[]
    for seed in plan['seeds']:
        if seed:
            if report:
                need((args.work/f'pythia-{seed}.json').is_file())
            fit = fb.fit(args,args.work,TASK,data,'pythia',seed)
            need(fit['selectedStep']==fit['meta']['steps']==plan['steps'])
            training.append({k:fit[k] for k in ('meta','adapter','initial','validation','selectedStep')})
        for repeat in plan['repeat']:
            ck,raw,texts,sizes = responses(args,plan,seed,repeat,prompts,keys,not report)
            if report:
                cases = [grade(args.study,label(r,t),n) for r,t,n in zip(rows,texts,sizes,strict=True)]
                results.append(dict(seed=seed,repeat=repeat,checkpoint=ck,raw=raw,cases=cases))
            print('Completed',seed,repeat,len(texts),flush=True)
    if report:
        ref = Path(__file__).resolve().parents[1]/'public'/(key+'-benchmark.json')
        immutable(args.work/(key+'-retest.json'),public_report(args.study,ref,plan,training,results))

if __name__=='__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('action', choices=['align','run','report'])
    p.add_argument('study', choices=PINS)
    p.add_argument('--input', type=Path, required=True, help='Writing pack directory or Aya course JSON')
    p.add_argument('--checkout', type=Path, required=True)
    p.add_argument('--base', type=Path, required=True)
    p.add_argument('--work', type=Path, required=True)
    os.umask(0o077)
    execute(p.parse_args())
