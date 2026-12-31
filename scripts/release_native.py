"""Train Pythia 1.5.0 and test the native CPU decoder against the fixed field split."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess

import field_benchmark as fb
from field_predict import read_adapter, cases

VERSION='1.5.0'
COMMIT='ff593a045a01fc65825b304f70214a842672d15d'
DEFAULT='1.1'  # The generate command's repetition penalty. Temperature stays zero.
TASKS=('writing','dialogue','brief','math')
TESTS=(*TASKS,'external')
ROOT=Path(__file__).resolve().parents[1]
ALIGN={
    'brief':'290acd1d9f5e4af8f1045515de50fd07aac10b4db8420fdea914f123ede5d0ef',
    'dialogue':'481d4de6c47fc29abcd12eb964a3807dd0038dd1fcf47a4864c103b06dc400bb',
    'math':'f6f569bfaa2a3ab5e34d1386506607117ab8c7647cf9ebb8e962f975f1884e5b',
    'writing':'fc4aa081046e3f636780815b847b1b622ded87a542015b5f96bbcce74cbc5dfe',
}
def need(ok,message='Mismatched release study.'):
    if not ok:raise ValueError(message)

def digest(value):
    return hashlib.sha256(json.dumps(value,ensure_ascii=False,sort_keys=True,allow_nan=False).encode()).hexdigest()

def read(path):
    need(path.is_file() and not path.is_symlink(),'Missing file or unexpected link '+path.name)
    return json.loads(path.read_bytes())

def immutable(path,record):
    if path.exists():
        need(read(path)==record,'Record changed. Use a new work directory for '+path.name)
    else:
        with path.open('x',encoding='utf8') as file:
            json.dump(record,file,ensure_ascii=False,allow_nan=False,indent=2)
            file.write('\n')

def source_for(task):
    return 'writing' if task=='external' else task

def metadata(task,seed,repeat,checkpoint,binary,prompts):
    need(task in TESTS and seed in (0,*fb.SEEDS) and repeat in ('1',DEFAULT))
    need((checkpoint==fb.MODEL)==(seed==0))
    source=source_for(task)
    return dict(version=VERSION,commit=COMMIT,binary=binary,task=task,source=source,seed=seed,
                checkpoint=checkpoint,prompts=digest(prompts),lessons=fb.lesson_hash(source),
                temperature=0,repeat=repeat,limit=fb.EXTERNAL_LIMIT if task=='external' else fb.RECIPE[source]['limit'])

def command(binary,base,meta,adapter,question):
    return [binary,'generate',base,'--cpu',*(['--adapter',adapter] if adapter else []),
            '--prompt',question,'--max',meta['limit'],'--temp',0,'--repeat',meta['repeat'],'--seed',meta['seed'] or 42]

def checked(raw,prompt):
    need(raw.startswith(prompt),'The native CLI did not echo the complete prompt.')
    return raw[len(prompt):]

def resume(path,meta,keys):
    need(keys and len(keys)==len(set(keys)))
    if not path.exists():return []
    batch=read(path)
    answers=batch['answers']
    need(batch['meta']==meta and batch['keys']==keys and isinstance(answers,list) and len(answers)<=len(keys)
       and all(type(s) is str for s in answers),'Changed prompts, checkpoint or decoder.')
    return answers

def align(args,data):
    expect=subprocess.check_output([args.pythia,'--version'],text=True,timeout=30).strip()
    need(expect=='pythia '+VERSION,'Use the pinned CLI.')
    checkout=args.checkout
    def git(*options):
        return subprocess.check_output(['git','-C',str(checkout),*options],text=True,timeout=30).strip()
    need(git('rev-parse','HEAD')==COMMIT and not git('status','--porcelain','--untracked-files=no'),
         'Use the unmodified Pythia v1.5.0 sources.')
    need(fb.sha(args.base/'model.safetensors')==fb.MODEL,'Unexpected base model.')
    args.work.mkdir(mode=0o700,exist_ok=True,parents=True)
    record=args.work/'protocol.json'
    new=not record.exists()
    binary=fb.sha(args.pythia)
    code={name:fb.sha(Path(__file__).with_name(name)) for name in
          ('release_native.py','field_benchmark.py','field_predict.py','field_scores.py','generate.py')}
    datasets={}
    for task in TASKS:
        folder=args.work/task
        folder.mkdir(mode=0o700,exist_ok=True)
        if new:
            need(not any(folder.iterdir()),'Use an empty work directory.')
            fb.prepare(args.base,args.pythia,folder,task,data['lessons'][task])
        files={k:fb.sha(folder/k) for k in ('tokens.json','train.jsonl','validation.jsonl','chat.jsonl')}
        need(files['tokens.json']==ALIGN[task],task+' token alignment changed.')
        datasets[task]=files
    plan=dict(format=1,binary=binary,commit=COMMIT,version=VERSION,model=fb.MODEL,lessons=fb.LESSONS,
              dialogue=fb.DIALOGUE,seeds=list(fb.SEEDS),recipe=fb.RECIPE,repeat=['1',DEFAULT],temperature=0,
              cpu=True,inputs=datasets,code=code)
    immutable(record,plan)
    print('Verified',VERSION,digest(plan),flush=True)
    return plan

def records(args,data,task,seed,repeat,binary,generate=False):
    source=source_for(task)
    folder=args.work/source
    adapter,sha=read_adapter(folder,source,'pythia',seed)
    rows=cases(data,task)
    prompts=[fb.chat(source,r['question']) for r in rows]
    keys=[r['key'] for r in rows]
    meta=metadata(task,seed,repeat,sha,binary,prompts)
    name=f'{task}-native-{seed}-r{repeat}'
    path=folder/(name+'.json')
    log=folder/(name+'.log')
    answers=resume(path,meta,keys)
    if generate:
        print(name,len(answers),'/',len(rows),flush=True)
        for i in range(len(answers),len(prompts)):
            cmd=command(args.pythia,args.base,meta,adapter,prompts[i])
            reply=fb.call(cmd,log,timeout=600)
            answers.append(checked(reply,prompts[i]))
            fb.save(path,dict(meta=meta,keys=keys,answers=answers))
            if (i+1)%8==0:print(name,i+1,'/',len(rows),flush=True)
    need(len(answers)==len(keys),'Incomplete decoding for '+name)
    return meta,rows,answers,fb.sha(path)

def run(args):
    os.umask(0o077)
    if not __debug__:raise RuntimeError('Run without Python optimization flags.')
    args.extended=False
    args.pythia=args.checkout/'target/release/pythia'
    data=fb.read_packs(args.lessons,TASKS)
    plan=align(args,data)
    if args.action=='align':return
    if args.action=='report':
        from release_scores import report
        result=report(args,data,plan)
        immutable(args.work/'retest.json',result)
        print('Verified',result['questions'],'questions and',result['answers'],'new native answers.')
        return
    for seed in args.seeds:
        for task in args.tasks:
            parts=data['lessons'][task]
            if seed and args.action in ('train','run'):
                fb.fit(args,args.work/task,task,parts,'pythia',seed)
            if args.action in ('generate','run'):
                for repeat in args.repeat:
                    for test in (task,'external') if task=='writing' else (task,):
                        records(args,data,test,seed,repeat,plan['binary'],True)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('action',choices=['align','train','generate','run','report'])
    p.add_argument('--checkout',type=Path,required=True,help='Clean source checkout with a local locked release build')
    p.add_argument('--lessons',type=Path,default=ROOT/'runtime/lessons.json')
    p.add_argument('--base',type=Path,default=ROOT/'runtime/qwen2.5')
    p.add_argument('--work',type=Path,required=True)
    p.add_argument('--tasks',nargs='+',choices=TASKS,default=TASKS)
    p.add_argument('--seeds',nargs='+',type=int,choices=[0,*fb.SEEDS],default=[0,*fb.SEEDS])
    p.add_argument('--repeat',nargs='+',choices=['1',DEFAULT],default=['1',DEFAULT])
    run(p.parse_args())
