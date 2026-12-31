"""Matched CPU experiments against an unmodified Pythia CLI. SPDX-License-Identifier: MIT"""
import argparse
import hashlib
import json
import math
import os
import subprocess
import sys
import time
from pathlib import Path
from world_data import SYSTEM as ORIGINAL
from dialogue_data import SYSTEM as DIALOGUE_SYSTEM

from list_data import SYSTEM as LIST_SYSTEM

SYSTEM={**ORIGINAL,'writing-notes':ORIGINAL['writing'],'dialogue':DIALOGUE_SYSTEM,'aya-dialogue':DIALOGUE_SYSTEM,'lists':LIST_SYSTEM,'reading':DIALOGUE_SYSTEM}
LIST_SHA='ba3348703b3f07f44d49c55147313c8a3a81d66c2ed0da738d1f985a9017ac36'
MEMBERS=('Echo','Pip','Mist','Zip','Drift','Kip')
MIXED='a1cf9fadcb3db8684efade5eaffd977dfc73b2fbf642442f118a6aea2084852e'
MEMBER_TEST='16690392c1f4f95daa4e1073eedea9dffb6efec2b34c94117f56f321374e0d28'
PASSAGES='536aed0b7c12b5b6d81159368b98adbe3e36a28ec2939cd2e07f1c37d6011e16'
HOT_TEST='a07764e1276ab626727a2dad4f1abee8979abceeaec29726f1813ecadcdc1c76'
PASSAGE_RECIPE={'reading':dict(batch=2,epochs=2,rate=.0001,window=432,limit=64)}
MEMBER_RECIPE={k:dict(batch=2,epochs=1,rate=.00002,window=704,limit=768) for k in MEMBERS}
LIST_RECIPE={'lists':dict(batch=2,epochs=1,rate=.000075,window=432,limit=192)}


def chat(task,question):
    return ('<|im_start|>system\n'+SYSTEM[task]+'<|im_end|>\n<|im_start|>user\n'+
            question.strip()+'<|im_end|>\n<|im_start|>assistant\n')


RECIPE = {
    "dialogue": dict(batch=2, epochs=2, rate=.00006, window=432, limit=256),
    "writing": dict(batch=2, epochs=2, rate=.00008, window=288, limit=256),
    "brief": dict(batch=2, epochs=3, rate=.0002, window=160, limit=96),
    "math": dict(batch=2, epochs=2, rate=.0001, window=432, limit=256),
}
# A separately reported study on new questions, using the full first
# rotation with the release's conservative writing and dialogue settings.
EXTENDED = {
    "dialogue": dict(batch=2, epochs=1, rate=.00002, window=432, limit=256),
    "writing": dict(batch=2, epochs=1, rate=.000025, window=352, limit=256),
    "brief": dict(batch=2, epochs=2, rate=.0001, window=160, limit=96),
    "math": dict(batch=2, epochs=2, rate=.0001, window=432, limit=256),
}
LIBRARY='6f6bccfc7036e7369463ff865932aefaeed6361e403c9ad441e9ffb6e5eaaace'
TRANSFER='d7c3037d178dcce18331c1e3caf79392cf3d32f3278d9c52a9e136a4fbbf53e6'
SEEDS = (42,91)
EXTERNAL_LIMIT=256
MODEL = 'fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe'
LESSONS = '2e51068cc450aa701c64bdf76ba7050ce1b3931fe630079fe848800a2e2441ae'
DIALOGUE = 'b6b7b3d250d0abb28d2a3d0db0860f1208781b6a42a53de4c9c9b51f13af748c'
GENERATE = Path(__file__).with_name('generate.py').resolve()


def sha(file):
    with file.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


MATH_COURSES=('math-words','math-equations')


def recipe(extended,task=None):
    if task=='writing-notes':
        if extended:
            raise ValueError('Use writing_study.py for the multilingual writing course.')
        return {task:dict(batch=2,epochs=1,rate=.00002,window=768,limit=896)}
    if task=='aya-dialogue':
        if extended:
            raise ValueError('Use language_study.py for the balanced language course.')
        return {task:dict(batch=2,epochs=1,rate=.00004,window=352,limit=256)}
    if task in MATH_COURSES:
        if extended:
            raise ValueError('Use steps_study.py for the intensive math courses.')
        return {task:dict(batch=2,epochs=1,rate=.00007,window=432,limit=384)}
    if task=='reading':
        if extended:
            raise ValueError('Use passage_benchmark.py for the reading study.')
        return PASSAGE_RECIPE
    if task in MEMBERS:
        if extended:
            raise ValueError('Use member_benchmark.py for the mixed study.')
        return MEMBER_RECIPE
    if task=='lists':
        if extended:
            raise ValueError('Lists are an independent study.')
        return LIST_RECIPE
    return EXTENDED if extended else RECIPE


def lesson_hash(task,extended=False):
    if task=='writing-notes':
        from notebook_data import PRACTICE,EXAM
        return hashlib.sha256((PRACTICE[1]+EXAM[1]).encode()).hexdigest()
    if task=='aya-dialogue':
        from language_data import DIGEST
        return DIGEST
    if task in MATH_COURSES:
        from step_data import FINGERPRINTS,FINAL
        values=FINGERPRINTS[task.split('-')[1]]
        return hashlib.sha256((''.join(values)+FINAL).encode()).hexdigest()
    if task=='reading':
        return hashlib.sha256((PASSAGES+MEMBER_TEST+HOT_TEST).encode()).hexdigest()
    if task in MEMBERS or task=='base':
        return hashlib.sha256((task+MIXED+MEMBER_TEST).encode()).hexdigest()
    if task=='lists':
        return LIST_SHA
    original=DIALOGUE if task=='dialogue' else LESSONS
    if extended:
        return hashlib.sha256((original+LIBRARY+TRANSFER).encode()).hexdigest()
    return original


def expanded_examples(data,bank,tests):
    for task,parts in data['lessons'].items():
        # Exact equivalent of trainingSplit(..., 'full', cycle, 0).
        initial=parts['train']
        extra=bank[task]
        size=min(len(initial)+len(extra),128)
        n=math.floor(size*len(initial)/(len(initial)+len(extra))+.5)
        parts['train']=initial[:n]+extra[:size-n]
        parts['validation']=parts['validation'][:32]
        parts['test']=tests[task]
    data['external']=tests['external']
    return data


def read_packs(path,tasks,extended=False):
    if sha(path)!=LESSONS:
        raise ValueError('Expected the pinned benchmark split.')
    data=json.loads(path.read_text(encoding='utf8'))
    if 'lists' in tasks:
        items=path.with_name('list-tests.json')
        if extended or sha(items)!=LIST_SHA:
            raise ValueError('Use the separate list study with a pinned split.')
        data['lessons'].update(json.loads(items.read_bytes())['lessons'])
    if 'dialogue' in tasks:
        extra=path.with_name('dialogue-tests.json')
        if sha(extra)!=DIALOGUE:
            raise ValueError('Expected the pinned conversation split.')
        data['lessons'].update(json.loads(extra.read_text(encoding='utf8'))['lessons'])
    if extended:
        bank=path.with_name('library.json')
        test=path.with_name('transfer.json')
        if sha(bank)!=LIBRARY or sha(test)!=TRANSFER:
            raise ValueError('Use the pinned additional training and test collections.')
        return expanded_examples(data,json.loads(bank.read_bytes())['train'],json.loads(test.read_bytes())['test'])
    return data


def save(path, obj):
    tmp=path.with_suffix('.partial')
    tmp.write_text(json.dumps(obj, ensure_ascii=False, allow_nan=False, indent=2)+'\n', encoding='utf8')
    tmp.replace(path)


def lines(path, rows):
    text=''.join(json.dumps(r,ensure_ascii=False)+'\n' for r in rows)
    if path.exists() and path.read_text(encoding='utf8')!=text:
        raise ValueError('Existing file differs. Choose a new work area.')
    path.write_text(text,encoding='utf8')


def call(cmd, log, timeout=5400):
    with log.open('a') as err:
        p=subprocess.run(list(map(str,cmd)),stdout=subprocess.PIPE,stderr=err,timeout=timeout)
    if p.returncode:
        raise RuntimeError(f'Process failure {p.returncode} in {cmd[0]}. Inspect {log}.')
    return p.stdout.decode('utf8')


def prepare(base,cli,folder,task,parts,extended=False):
    from tokenizers import Tokenizer
    tokenizer=Tokenizer.from_file(str(base/'tokenizer.json'))
    encoded=[]
    dialogs=[]
    for key in ('train','validation'):
        rows=[]
        for r in parts[key]:
            topic=r['topic'] if task in MEMBERS else ('math' if task in MATH_COURSES else task)
            prompt=chat(topic,r['question'])
            answer=r['answer']
            rows.append(dict(prompt=prompt,completion=answer))
            messages=[dict(role=role,content=content) for role,content in
                      zip(('system','user','assistant'),(SYSTEM[topic],r['question'],answer))]
            dialogs.append(dict(messages=messages))
            if (folder/'tokens.json').exists():
                continue
            # Validate the actual rendered prompt and the supervised part of
            # every conversation. Pythia adds one masked trailing newline.
            m=folder/'compare.json'
            save(m,messages)
            got=json.loads(call([cli,'dbg-chat-encode',base,'--messages',m],folder/'align.log',120))
            prefix=tokenizer.encode(prompt,add_special_tokens=False).ids
            target=tokenizer.encode(answer,add_special_tokens=False).ids+[151645]
            n=len(prefix)+len(target)
            if (got['ids'][:n]!=prefix+target or got['ids'][n:] not in ([],[198]) or
                got['mask']!=[False]*len(prefix)+[True]*len(target)+[False]*(len(got['ids'])-n)
                or len(got['ids'])>recipe(extended,task)[task]['window']):
                raise ValueError('Token or mask mismatch for '+r['key'])
            encoded.append({'key':r['key'],'context':len(prefix),'target':len(target)})
        lines(folder/(key+'.jsonl'),rows)
    lines(folder/'chat.jsonl',dialogs)
    if encoded:
        save(folder/'tokens.json',encoded)
    checks=json.loads((folder/'tokens.json').read_text())
    expected=[r['key'] for part in ('train','validation') for r in parts[part]]
    if ([r['key'] for r in checks]!=expected or any(
        x['context']<1 or x['target']<2 or x['context']+x['target']>recipe(extended,task)[task]['window']
        for x in checks)):
        raise ValueError('Incomplete token checks.')


def fit(args,folder,task,parts,engine,seed):
    config=recipe(args.extended,task)[task]
    batch=config['batch']
    interval=len(parts['train'])//batch
    steps=interval*config['epochs']
    nval=len(parts['validation'])
    fraction=nval/(len(parts['train'])+nval)
    assert nval>0 and 0<fraction<.5 and len(parts['train'])==batch*interval
    out=folder/f'{engine}-{seed}'
    log=folder/(out.name+'.log')
    info=folder/(out.name+'.json')
    meta=dict(task=task,seed=seed,engine=engine,steps=steps,recipe=config,base=MODEL,
              lessons=lesson_hash(task,args.extended),train=sha(folder/'train.jsonl'),validation=sha(folder/'validation.jsonl'))
    weight=out/('adapters.safetensors' if engine=='spyrm' else 'adapter_model.safetensors')
    if info.exists():
        prior=json.loads(info.read_text())
        if prior['adapter']!=sha(weight) or prior['meta']!=meta:
            raise ValueError('Saved experiment differs.')
        return prior
    if out.exists():
        raise ValueError(f'Incomplete run in {out}, preserve it and move it aside before retrying.')
    base=args.base
    common=['--seed',seed,'--lr',config['rate'],'--warmup',5,'--targets','attn','--batch',batch,'--out',out]
    if engine=='spyrm':
        cmd=[sys.executable,'-B',GENERATE,'train','--base',base,'--train',folder/'train.jsonl',
             '--validation',folder/'validation.jsonl','--layers',24,'--rank',8,'--scale',2,
             '--weight-decay',0,'--device','cpu','--schedule','cosine','--select','best',
             '--epochs',config['epochs']]
    else:
        cmd=[args.pythia,'train',base,folder/'chat.jsonl','--cpu','--lora',8,'--alpha',16,'--val',fraction,
             '--wd',0,'--steps',steps,'--seq',config['window'],'--eval-every',interval]
    print('Fitting',task,engine,seed,steps,flush=True)
    start=time.monotonic()
    raw=call(cmd+common,log,timeout=9000)
    elapsed=round(time.monotonic()-start,3)
    with log.open('a') as stream:
        stream.write(raw)
    if engine=='spyrm':
        result=json.loads(raw.strip().splitlines()[-1])
        assert result['steps']==steps and result['parameters']==1081344
        selected=result['epoch']*interval
        initial=result['baseLoss']
        loss=result['validationLoss']
    else:
        result=json.loads((out/'train_log.json').read_text())
        assert result['log'][-1]['step']==steps
        initial=result['base_val']
        # The CLI falls back to the last trained epoch if none beats step zero.
        best=min(result['log'],key=lambda v:v['val'])
        chosen=best if best['step'] else result['log'][-1]
        selected=chosen['step']
        loss=chosen['val']
    run=dict(meta=meta,selectedStep=selected,trainSeconds=elapsed,initial=initial,
             validation=loss,adapter=sha(weight))
    save(info,run)
    print('Finished',task,engine,seed,elapsed,selected,initial,loss,flush=True)
    return run


def options():
    root=Path(__file__).resolve().parents[1]
    ap=argparse.ArgumentParser()
    ap.add_argument('--base',type=Path,default=root/'runtime/qwen2.5')
    ap.add_argument('--lessons',type=Path,default=root/'runtime/lessons.json')
    ap.add_argument('--pythia',default='pythia')
    ap.add_argument('--work',type=Path,required=True)
    ap.add_argument('--extended',action='store_true',help='Use the additional rotation and its disjoint tests. Choose a fresh work folder.')
    ap.add_argument('--tasks',nargs='+',choices=[*RECIPE,*LIST_RECIPE],default=['brief','writing','math','dialogue'])
    ap.add_argument('--seeds',type=int,nargs='+',choices=SEEDS,default=SEEDS)
    ap.add_argument('--engines',choices=['spyrm','pythia'],nargs='+',default=['spyrm','pythia'])
    ap.add_argument('action',choices=['align','fit'])
    return ap.parse_args()


def main():
    args=options()
    os.umask(0o077)
    os.environ.update(HF_HUB_OFFLINE='1',PYTHONDONTWRITEBYTECODE='1',TOKENIZERS_PARALLELISM='false')
    if sha(args.base/'model.safetensors')!=MODEL or sha(args.lessons)!=LESSONS:
        raise ValueError('Pinned inputs required.')
    if subprocess.check_output([args.pythia,'--version'],text=True).strip()!='pythia 1.3.1':
        raise ValueError('Use the pinned Pythia CLI.')
    data=read_packs(args.lessons,args.tasks,args.extended)
    for task in args.tasks:
        folder=args.work/task
        folder.mkdir(parents=True,exist_ok=True)
        prepare(args.base,args.pythia,folder,task,data['lessons'][task],args.extended)
        print('Aligned',task,flush=True)
    if args.action=='align':
        return
    for seed in args.seeds:
        for task in args.tasks:
            for engine in (args.engines if seed==42 else reversed(args.engines)):
                fit(args,args.work/task,task,data['lessons'][task],engine,seed)


if __name__=='__main__':
    main()
