"""Exploratory replay of the existing Aya checkpoints under one MLX decoder.
Keep separate from the native CPU comparison. See docs/language-study.md.
SPDX-License-Identifier: MIT
"""
from collections import defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import json
import os
import random
import subprocess
import sys

from field_benchmark import GENERATE, MODEL, SEEDS, call, chat, lines, save, sha
from field_predict import read_adapter
from field_scores import convert
from language_data import DIGEST, LANG, need, verify
from language_study import ENGINES, TASK, LIMIT, detect, detector, diagnostics

ROOT = GENERATE.parent.parent
GUIDE = ROOT / 'engine' / 'output-language.mjs'
MODES = ('greedy', 'prose', 'auto')
MEASURES = ('matched', 'unknown', 'loop', 'copy', 'capped', 'clean')
PAIRS = (('greedy','prose'), ('prose','auto'), ('greedy','auto'))


def guided_inputs(questions):
    """Use the site's actual optional hints. Never send keys, answers or labels."""
    need(questions and all(type(q) is str and q.strip() for q in questions))
    script = """
        import {readFileSync} from 'node:fs'
        import {outputGuide} from './engine/output-language.mjs'
        const prompts=JSON.parse(readFileSync(0,'utf8'))
        console.log(JSON.stringify(prompts.map(q=>outputGuide('dialogue',q,'auto'))))
    """
    raw = subprocess.run(['node', '--input-type=module','-e',script], cwd=ROOT, timeout=20,
                         input=json.dumps(questions).encode(), capture_output=True, check=True)
    guides = json.loads(raw.stdout)
    result = []
    for q,hint in zip(questions,guides,strict=True):
        if hint is None:
            result.append((None,q.strip()))
        else:
            need(hint['language'] in LANG and hint['hint'].strip() and '<|' not in hint['hint'])
            result.append((hint['language'],q.strip()+'\n\n'+hint['hint']))
    return result


def decode_jobs(questions, guided):
    jobs = [(mode,i,chat(TASK,q)) for mode in MODES[:2] for i,q in enumerate(questions)]
    need(len(guided) == len(questions))
    for i,(code,q) in enumerate(guided):
        if code is not None:
            need(q.startswith(questions[i].strip()+'\n\n') and code in LANG)
            jobs.append(('auto',i,chat(TASK,q)))
        else:
            need(q == questions[i].strip())
    return jobs


def checked(rows, guided, records, classify=detect):
    plan = decode_jobs([r['question'] for r in rows],guided)
    results = {mode:[None]*len(rows) for mode in MODES}
    for (mode,i,_),r in zip(plan,records,strict=True):
        tokens = r['tokens']
        need((mode,i) == (r['mode'],r['i']) and type(r['text']) is str and
             type(tokens) is int and 0 <= tokens <= LIMIT, 'Invalid answer or order.')
        info = diagnostics(rows[i],r['text'],classify)
        clean = info['matched'] and not info['copy'] and not info['loop'] and tokens < LIMIT
        results[mode][i] = dict(**info,tokens=tokens,capped=tokens==LIMIT,clean=clean)
    # Sampling resets to the same seed for every row. No hint means an
    # identical input, so carry that result over including failures.
    for i,(code,_) in enumerate(guided):
        if code is None:
            results['auto'][i] = results['prose'][i]
    return results


def deltas(pairs, rounds=5000):
    """Compare settings for each prompt, average seeds, then resample by language."""
    need(pairs and rounds >= 1)
    groups = defaultdict(list)
    seen = set()
    for items in zip(*(a for pair in pairs for a in pair),strict=True):
        first = items[0]
        need(first['id'] not in seen and first['lang'] in LANG and
             len({(r['id'],r['lang']) for r in items})==1, 'Unpaired or duplicated trial.')
        seen.add(first['id'])
        groups[first['lang']].append([
            sum(y[k]-x[k] for x,y in zip(items[::2],items[1::2]))/len(pairs) for k in MEASURES])
    need(seen)
    def means(values):
        return [sum(v)/len(seen) for v in zip(*values)]
    means_all = means([r for block in groups.values() for r in block])
    rng = random.Random(29)
    samples = [means([r for block in groups.values() for r in rng.choices(block,k=len(block))])
               for _ in range(rounds)]
    report = {}
    for k,mid,col in zip(MEASURES,means_all,zip(*samples),strict=True):
        ordered = sorted(col)
        report[k] = dict(delta=round(mid,7),low=round(ordered[int(.025*rounds)],7),
                         high=round(ordered[int(.975*rounds)],7))
    return report


def counts(rows):
    return dict(n=len(rows),tokens=sum(r['tokens'] for r in rows),
                **{k:sum(r[k] for r in rows) for k in MEASURES})


def load_model(opts,engine,seed):
    if engine == 'base':
        return None,MODEL
    folder = opts.work / TASK
    adapter,checksum = read_adapter(folder,TASK,engine,seed)
    if engine == 'pythia':
        audit = json.loads((folder/f'likelihood-pythia-{seed}.json').read_bytes())
        need(audit['meta'] == dict(checkpoint=checksum,lessons=DIGEST,runner=sha(GENERATE),
                                   converter=sha(GENERATE.with_name('field_scores.py'))) and
             audit['parity']==[True]*3,'First run the native report and verify PEFT conversion.')
    return adapter,checksum


def collect(opts,meta,adapter,jobs,allow_new):
    engine,seed = meta['engine'],meta['seed']
    file = opts.out / f'{engine}-{seed}.json'
    prior = json.loads(file.read_bytes()) if file.exists() else {'meta':meta,'raw':[]}
    raw = prior['raw']
    need(prior['meta']==meta and len(raw)<=len(jobs),'Incompatible cache. Use another output folder.')
    if len(raw)==len(jobs):
        return raw
    need(allow_new,'Incomplete runs. Finish generating each checkpoint before reporting.')
    with TemporaryDirectory(dir=opts.out) as tmp:
        dest = Path(tmp)
        if engine=='pythia':
            convert(adapter,dest,opts.base)
            adapter = dest
        extra = ['--adapter',adapter] if adapter else []
        while len(raw)<len(jobs):
            start = len(raw)
            mode = jobs[start][0]
            block = [j for j in jobs[start:start+12] if j[0]==mode]
            path = dest / f'{start}.jsonl'
            lines(path,[{'prompt':j[2]} for j in block])
            flags = [] if mode=='greedy' else ['--prose']
            response = call([sys.executable,'-B',GENERATE,'predict','--device',opts.device,
                             '--base',opts.base,*extra,'--max-tokens',LIMIT,*flags,
                             '--prompts',path],file.with_suffix('.log'),timeout=1200)
            payload = json.loads(response.strip().splitlines()[-1])
            need(payload['kind']=='done' and not payload.get('trimmed'))
            batch = [dict(mode=mode,i=i,text=t,tokens=n) for (_,i,_),t,n in zip(
                block,payload['predictions'],payload['tokens'],strict=True)]
            raw.extend(batch)
            save(file,prior)
            print(engine,seed,mode,len(raw),len(jobs),flush=True)
    return raw


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('action',choices=('plan','run','report'))
    p.add_argument('--course',type=Path,required=True)
    p.add_argument('--work',type=Path,required=True)
    p.add_argument('--out',type=Path,required=True)
    p.add_argument('--base',type=Path,default=Path('runtime/qwen2.5'))
    p.add_argument('--device',choices=('cpu','gpu'),default='gpu')
    p.add_argument('--engine',choices=('base',*ENGINES))
    opts = p.parse_args()
    if bool(opts.engine)!=(opts.action=='run'):
        p.error('Choose one engine per run. Leave it blank for plan and report.')
    os.umask(0o077)
    detector()
    rows = verify(opts.course.read_bytes())['test']
    questions = [r['question'] for r in rows]
    guided = guided_inputs(questions)
    jobs = decode_jobs(questions,guided)
    model = {k:sha(opts.base/k) for k in ('model.safetensors','tokenizer.json','tokenizer_config.json','config.json')}
    need(model['model.safetensors']==MODEL and LIMIT==256)
    files = ('language_decode.py','language_study.py','field_benchmark.py','field_scores.py','generate.py')
    fixed = dict(format=1,model=model,course=DIGEST,limit=LIMIT,device=opts.device,
                 decoder={k:sha(GENERATE.with_name(k)) for k in files},guide=sha(GUIDE),
                 keys=[r['key'] for r in rows],hints=[code for code,_ in guided])
    print(len(rows),'prompts,',len(jobs),'decodes per checkpoint')
    if opts.action=='plan':
        return
    output = opts.out/'report.json'
    need(not output.exists(),'Preserve the existing report.')
    opts.out.mkdir(exist_ok=True,parents=True)
    summary = []
    changes = {}
    for engine in ([opts.engine] if opts.engine else ['base',*ENGINES]):
        results = []
        for seed in ([0] if engine=='base' else SEEDS):
            adapter,checksum = load_model(opts,engine,seed)
            spec = dict(engine=engine,seed=seed,checkpoint=checksum)
            records = collect(opts,dict(**spec,**fixed),adapter,jobs,opts.action=='run')
            modes = checked(rows,guided,records)
            results.append(modes)
            by_mode = {}
            for name,cases in modes.items():
                langs = {k:counts([r for r in cases if r['lang']==k]) for k in LANG}
                by_mode[name] = dict(summary=counts(cases),languages=langs,cases=cases)
                print(engine,seed,name,counts(cases),flush=True)
            summary.append(dict(**spec,modes=by_mode))
        if opts.action=='report':
            changes[engine] = {a+'To'+b.title():deltas([(r[a],r[b]) for r in results]) for a,b in PAIRS}
    if opts.action=='report':
        save(output,dict(format='spyrm-optional-decoding-1',exploratory=True,meta=fixed,
                         perCheckpoint=len(jobs),runs=summary,deltas=changes))


if __name__=='__main__':
    main()
