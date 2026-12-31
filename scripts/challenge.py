"""Direct CPU comparison. Independent jobs share frozen split files, not weights."""
import argparse
import json
import hashlib
import subprocess
import sys
from pathlib import Path
from benchmark import dump, invoke


def fixture(task):
    module = (Path(__file__).resolve().parents[1] / 'engine/curriculum.mjs').as_uri()
    js = "import {settings,curriculum} from "+json.dumps(module)+";const k=process.argv[1];console.log(JSON.stringify([settings[k],curriculum(k)]))"
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',js,task]))


def score(task, test, predictions):
    if len(predictions) != len(test):
        raise ValueError("Missing predictions.")
    pairs = [(x["completion"].strip(), y.strip()) for x, y in zip(test, predictions)]
    scores = dict(exact=sum(a == b for a,b in pairs), total=len(test))
    if task == 'long':
        scores['paragraphs'] = sum(sum(x == y for x,y in zip(a.split('\n\n'),b.split('\n\n'))) for a,b in pairs)
        scores['paragraphTotal'] = len(test)*5
        scores['finished'] = sum(b.endswith(a.split('. ')[-1]) for a,b in pairs)
    if task == 'logic':
        scores['ports'] = sum(a.split(' -> ')[-1] == b.split(' -> ')[-1] for a,b in pairs)
        groups = {}
        for x, (a,b) in zip(test,pairs):
            groups.setdefault(x['prompt'].splitlines()[0],[]).append(a==b)
        assert all(len(ok)==2 for ok in groups.values())
        scores['both'] = sum(all(ok) for ok in groups.values())
    if task == 'multi':
        for x,(a,b) in zip(test,pairs):
            lang=x['prompt'].splitlines()[0].split()[-1]
            scores[lang] = scores.get(lang,0)+int(a==b)
    return scores


def transfer_cases(test):
    # Additional out-of-vocabulary check. Hold every other input, target
    # and adapter fixed, replacing only the port names.
    original="Dover Lima Oslo Nice Boston Sydney Lisbon Tokyo".split()
    unseen="Malaga Busan Tangier Rio Helsinki Genoa Piraeus Split".split()
    def rename(text):
        for old,new in zip(original,unseen):
            text=text.replace(old,new)
        return text
    result=[dict(prompt=rename(x['prompt']),completion=rename(x['completion'])) for x in test]
    assert all(a['prompt']!=b['prompt'] and a['completion']!=b['completion'] for a,b in zip(result,test))
    return result


def emit_predictions(args,engine,seed,out,log,test,source,limit):
    base=args.base.resolve()
    script=Path(__file__).with_name('generate.py').resolve()
    if engine=='spyrm':
        text,_=invoke([sys.executable,script,'predict','--base',base,'--adapter',out,'--prompts',source,
                       '--device','cpu','--max-tokens',limit],log,timeout=1200)
        return json.loads(text.strip().splitlines()[-1])['predictions']
    predictions=[]
    for row in test:
        p=row['prompt']
        text,_=invoke([args.pythia,'generate',base,'--adapter',out,'--prompt',p,'--cpu',
                       '--max',limit,'--temp',0,'--repeat',1,'--seed',seed],log)
        if not text.startswith(p):
            raise ValueError("Unexpected Pythia output.")
        predictions.append(text[len(p):])
    return predictions


def run(args):
    task=args.task
    params,rows=fixture(task)
    train,val,test=rows['train'],rows['validation'],rows['test']
    split_hash=hashlib.sha256(dump(train+val+test).encode()).hexdigest()
    assert len({r["prompt"] for r in train+val+test})==len(train+val+test)
    work=(args.work/task).resolve()
    work.mkdir(parents=True,exist_ok=True)
    for f,rs in [('train',train),('validation',val),('corpus',train+val),('prompts',[dict(prompt=x['prompt']) for x in test])]:
        path=work/(f+'.jsonl')
        if path.exists() and path.read_text(encoding='utf8')!=dump(rs):
            raise ValueError("Fixture changed.")
        path.write_text(dump(rs),encoding='utf8')
    with (args.base/'model.safetensors').open('rb') as f:
        model_hash=hashlib.file_digest(f,'sha256').hexdigest()
    if subprocess.check_output([args.pythia,'--version'],text=True).strip()!='pythia 1.3.1':
        raise ValueError("Pin the v1.3.1 release.")
    base=args.base.resolve()
    script=Path(__file__).with_name('generate.py').resolve()
    batch,epochs,limit=params['batch'],params['epochs'],params['maxTokens']
    lr,warmup=.0006,4
    if args.extended:
        if task=='long':
            batch,epochs,lr,warmup=1,7,.001,5
        elif task=='multi':
            batch,epochs,lr,warmup=2,6,.001,5
        else:
            raise ValueError('Extended recipes cover reports and language tasks.')
    interval=len(train)//batch
    assert interval*batch==len(train) and len(val)*4==len(train)
    for seed in args.seeds:
        for engine in (['spyrm','pythia'] if seed%2==0 else ['pythia','spyrm']):
            out=work/f"{engine}-{seed}"
            log=out.with_suffix('.log')
            dest=out.with_suffix('.json')
            if args.transfer:
                prior=json.loads(dest.read_text())
                if prior['datasetSha256']!=split_hash or prior['baseSha256']!=model_hash:
                    raise ValueError('Checkpoint inputs differ.')
                if (prior['engine'],prior['task'],prior['seed'],prior['extended'])!=(engine,task,seed,args.extended):
                    raise ValueError('Checkpoint recipe differs.')
                new=transfer_cases(test)
                target=work/(out.name+'-transfer.json')
                if target.exists():
                    raise ValueError('Transfer outputs already exist.')
                prompts=work/'transfer.jsonl'
                prompts.write_text(dump([dict(prompt=r['prompt']) for r in new]),encoding='utf8')
                ys=emit_predictions(args,engine,seed,out,log,new,prompts,limit)
                result=dict(engine=engine,seed=seed,task=task,scores=score(task,new,ys),predictions=ys)
                target.write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
                print(task,engine,seed,result['scores'],flush=True)
                continue
            if out.exists() or dest.exists():
                raise ValueError("Use a fresh work directory or a new seed.")
            common=['--seed',seed,'--lr',lr,'--warmup',warmup,'--targets','attn','--batch',batch]
            if engine=='spyrm':
                cmd=[sys.executable,script,'train','--base',base,'--train',work/'train.jsonl',
                     '--validation',work/'validation.jsonl','--out',out,'--epochs',epochs,'--layers',30,
                     '--device','cpu','--schedule','cosine','--select','best','--rank',8,'--scale',2,'--weight-decay',0]
            else:
                cmd=[args.pythia,'train',base,work/'corpus.jsonl','--cpu','--out',out,'--seq',params['window'],
                     '--lora',8,'--alpha',16,'--val',.2,'--wd',0,'--eval-every',interval,'--steps',interval*epochs]
            raw,elapsed=invoke(cmd+common,log,timeout=1800)
            with log.open('a') as f:
                f.write(raw)
            print(task,engine,seed,'trained',round(elapsed,3),flush=True)
            if engine=='spyrm':
                fit=json.loads(raw.strip().splitlines()[-1])
                assert fit['steps']==interval*epochs and fit['parameters']==921600
                selected=fit['epoch']*interval
            else:
                entries=json.loads((out/'train_log.json').read_text())['log']
                assert entries[-1]['step']==interval*epochs
                selected=min(entries,key=lambda e:e['val'])['step']
            predictions=emit_predictions(args,engine,seed,out,log,test,work/'prompts.jsonl',limit)
            result=dict(extended=args.extended,batch=batch,steps=interval*epochs,lr=lr,warmup=warmup,engine=engine,seed=seed,task=task,device='cpu',trainSeconds=round(elapsed,3),selectedStep=selected,
                        datasetSha256=split_hash,baseSha256=model_hash,scores=score(task,test,predictions),predictions=predictions)
            dest.write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
            print(task,engine,seed,result['scores'],flush=True)


if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('task',choices=['long','multi','logic'])
    ap.add_argument('--work',type=Path,required=True)
    ap.add_argument('--base',type=Path,default=Path('runtime/smollm'))
    ap.add_argument('--pythia',default='pythia')
    ap.add_argument('--transfer',action='store_true')
    ap.add_argument('--extended',action='store_true')
    ap.add_argument('--seeds',type=int,nargs='+',default=[42,91])
    run(ap.parse_args())
