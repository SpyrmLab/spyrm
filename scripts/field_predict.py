"""Generate the blind field-set outputs. Native CLIs only, no rewriting or tools."""
import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from field_benchmark import call, save, lines, sha, chat, SEEDS, RECIPE, EXTERNAL_LIMIT, MODEL, LESSONS, GENERATE, read_packs, lesson_hash, recipe


def cases(data,task):
    if task=='external':
        return [dict(key='ifeval-'+str(x['key']),question=x['prompt']) for x in data['external']]
    return data['lessons'][task]['test']


def read_adapter(folder,source,engine,seed,extended=False):
    if seed==0:
        return None,MODEL
    name=engine+'-'+str(seed)
    info=json.loads((folder/(name+'.json')).read_text())
    meta=info['meta']
    if (meta['task'],meta['seed'],meta['engine'],meta['base'],meta['lessons'],meta['recipe'])!=(
            source,seed,engine,MODEL,lesson_hash(source,extended),recipe(extended,source)[source]):
        raise ValueError('Unexpected adapter metadata.')
    path=folder/name
    weight=path/('adapters.safetensors' if engine=='spyrm' else 'adapter_model.safetensors')
    if sha(weight)!=info['adapter']:
        raise ValueError('Adapter changed.')
    return path,info['adapter']


def predict(args,data,task,engine,seed):
    source='writing' if task=='external' else task
    limit=EXTERNAL_LIMIT if task=='external' else recipe(args.extended,task)[task]['limit']
    folder=args.work/source
    folder.mkdir(exist_ok=True,parents=True)
    if seed and args.wait_for_fit:
        deadline=time.monotonic()+args.wait_for_fit
        marker=folder/f'{engine}-{seed}.json'
        if not marker.exists():
            print('Waiting for',marker,flush=True)
        while not marker.exists() and time.monotonic()<deadline:
            time.sleep(10)
    path,digest=read_adapter(folder,source,engine,seed,args.extended)
    option=['--adapter',path] if path else []
    rows=cases(data,task)
    prompts=[chat(source,r['question']) for r in rows]
    return native(args,folder,task,source,engine,seed,option,digest,limit,prompts,[r['key'] for r in rows])


def native(args,folder,task,source,engine,seed,option,digest,limit,prompts,keys):
    if not prompts or len(keys)!=len(prompts) or len(set(keys))!=len(keys):
        raise ValueError('Incomplete blind inputs.')
    name=f'{task}-{engine}-{seed}'
    log=folder/(name+'.txt')
    dest=folder/(name+'-answers.json')
    meta=dict(task=task,engine=engine,seed=seed,source=source,checkpoint=digest,lessons=lesson_hash(source,args.extended),limit=limit)
    answers=[]
    if dest.exists():
        old=json.loads(dest.read_text(encoding='utf8'))
        if old['meta']!=meta or old['keys']!=keys or len(old['answers'])>len(prompts):
            raise ValueError('Output not from this run.')
        answers=old['answers']
    print('Decode',name,len(answers),'/',len(prompts),flush=True)
    while len(answers)<len(prompts):
        i=len(answers)
        if engine=='spyrm':
            batch=prompts[i:i+12]
            p=folder/f'{name}-{i}.jsonl'
            lines(p,[dict(prompt=q) for q in batch])
            msg=call([sys.executable,'-B',GENERATE,'predict','--base',args.base,*option,
                      '--prompts',p,'--device','cpu','--max-tokens',limit],log)
            result=json.loads(msg.strip().splitlines()[-1])
            if len(result['predictions'])!=len(batch) or result['kind']!='done':
                raise RuntimeError('Incomplete predictions.')
            answers.extend(result['predictions'])
        else:
            q=prompts[i]
            msg=call([args.pythia,'generate',args.base,*option,'--cpu','--prompt',q,
                      '--max',limit,'--temp',0,'--repeat',1,'--seed',seed or 42],log,timeout=600)
            if not msg.startswith(q):
                raise RuntimeError('Pythia response lacks the original input.')
            answers.append(msg[len(q):])
        save(dest,dict(meta=meta,keys=keys,answers=answers))
        if len(answers)%12==0:
            print('Saved',name,len(answers),flush=True)
    print('Complete',name,len(answers),flush=True)
    return answers


def main():
    root=Path(__file__).resolve().parents[1]
    ap=argparse.ArgumentParser()
    ap.add_argument('--base',type=Path,default=root/'runtime/qwen2.5')
    ap.add_argument('--lessons',type=Path,default=root/'runtime/lessons.json')
    ap.add_argument('--work',type=Path,required=True)
    ap.add_argument('--pythia',default='pythia')
    ap.add_argument('--extended',action='store_true')
    ap.add_argument('--tasks',nargs='+',choices=[*RECIPE,'external','lists'],default=['brief','writing','external','math','dialogue'])
    ap.add_argument('--seeds',type=int,nargs='+',choices=[0,*SEEDS],default=[0,*SEEDS])
    ap.add_argument('--engines',nargs='+',choices=['spyrm','pythia'],default=['spyrm','pythia'])
    ap.add_argument('--wait-for-fit',type=int,default=0,metavar='SECONDS',
                    help='Allow training to finish each adapter before loading it.')
    args=ap.parse_args()
    if not 0<=args.wait_for_fit<=10800:
        ap.error('Choose between 0 and 10800 seconds.')
    os.umask(0o077)
    os.environ.update(HF_HUB_OFFLINE='1',PYTHONDONTWRITEBYTECODE='1',TOKENIZERS_PARALLELISM='false')
    if sha(args.base/'model.safetensors')!=MODEL or sha(args.lessons)!=LESSONS:
        raise ValueError('Pinned inputs required.')
    if subprocess.check_output([args.pythia,'--version'],text=True).strip()!='pythia 1.3.1':
        raise ValueError('Use the pinned Pythia CLI.')
    data=read_packs(args.lessons,args.tasks,args.extended)
    for seed in args.seeds:
        for task in args.tasks:
            for engine in (reversed(args.engines) if seed==91 else args.engines):
                predict(args,data,task,engine,seed)


if __name__=='__main__':
    main()
