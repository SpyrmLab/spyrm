"""Train six private language or writing continuations and measure transfer to prior tasks.

Never installs an adapter, changes a selection or trains on an exam answer.
See docs/language-study.md. SPDX-License-Identifier: MIT
"""
import argparse
from dataclasses import dataclass
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

from crew_exam import (BUDGETS, COUNTS, SCRIPTS, SOURCES, batch, check_unseen,
                       fingerprint, pack, private_file, selections, summarize)
from field_benchmark import GENERATE, MEMBERS, MODEL, chat, sha, lesson_hash
from language_data import DIGEST, LANG, need, normalized, verify
from language_study import LIMIT, TASK, detector, diagnostics, totals

SETTINGS = dict(layers=24, rank=8, scale=2, batch=2, targets='attn', epochs=1,
                warmup=5, schedule='cosine', lr=.00002, seed=42, select='last')
CODE = ('language_branch.py', 'language_study.py', 'language_data.py', 'crew_exam.py',
        'generate.py', 'field_benchmark.py', 'field_scores.py', 'member_benchmark.py',
        'quote.py', 'prose_check.py', '../engine/list-check.mjs')


def personal(rows, name):
    """Rotate 16 of the 24 balanced blocks. Every training row has four visits."""
    need(name in MEMBERS and len(rows) == 24*len(LANG))
    need(len({(r['key'],r['lang']) for r in rows}) == len(rows))
    blocks = [rows[i:i+len(LANG)] for i in range(0,len(rows),len(LANG))]
    need(all({r['lang'] for r in block} == set(LANG) for block in blocks))
    start = 4*MEMBERS.index(name)
    return [r for i in range(16) for r in blocks[(start+i) % 24]]


def writing_rotation(rows, name):
    """Same 18 groups of four as personal visits eight through twenty-five."""
    need(name in MEMBERS and len(rows)==72 and len({r['key'] for r in rows})==72)
    start = MEMBERS.index(name)
    sets = [rows[i:i+4] for i in range(0,72,4)]
    need(all(len({r['lang'] for r in part})==4 for part in sets))
    return [r for i in range(18) for r in sets[6*(i%3)+(start+i//3)%6]]


@dataclass(frozen=True)
class Course:
    task: str
    digest: str
    limit: int
    train: int
    validation: int
    test: int
    rotation: object
    measure: object
    source: str


def curriculum(opts):
    if opts.writing:
        from writing_study import TASK as task, LIMIT as limit, label, material
        spec = Course(task,lesson_hash(task),limit,72,12,24,writing_rotation,label,'writing')
        return spec, material(opts.writing)
    spec = Course(TASK,DIGEST,LIMIT,144,36,108,personal,diagnostics,'dialogue')
    return spec, verify(opts.course.read_bytes())


def pick(n):
    """Sixteen fixed midpoints per prior task, including all four reading strata."""
    need(n >= 16)
    return [(2*i+1)*n//32 for i in range(16)]


def changes(before, after):
    pairs = list(zip(before,after,strict=True))
    need(pairs and all(a[k] == b[k] for a,b in pairs for k in ('id','lang','tokens')),
         'Mismatched language targets.')
    delta = [int(b['matched'])-int(a['matched']) for a,b in pairs]
    return dict(gained=delta.count(1),lost=delta.count(-1),
                same=sum(a['hash']==b['hash'] for a,b in pairs))


def read(path):
    need(path.is_file() and not path.is_symlink(), 'Missing private file.')
    return json.loads(path.read_bytes())


def save(path, data):
    with TemporaryDirectory(dir=path.parent) as d:
        tmp = Path(d)/'out'
        private_file(tmp, data)
        os.link(tmp,path)


def check_plan(opts, models, code):
    prior = read(opts.exam/'plan.json')
    identity = fingerprint(prior)
    need(prior['format']==1 and prior['inputs']==SOURCES and prior['limits']==BUDGETS
         and prior['cases']==COUNTS and prior['device']==opts.device and prior['models']==models
         and all(code.get(k)==v for k,v in prior['code'].items()), 'Use the original exam environment.')
    report = read(opts.exam/'report.json')
    need(report['fingerprint']==identity and report['answers']==sum(COUNTS.values())*len(models),
         'Use a complete exam.')
    return identity


def prior_rows(opts, task, name, refs, identity):
    hits = {}
    for i in range(0,len(refs),16):
        tag = f'{name}-{task}-{i:03d}'
        keys = [r['key'] for r in refs[i:i+16]]
        cache = read(opts.exam/(tag+'.json'))
        need(cache['stamp']==fingerprint([identity,tag,keys])
             and cache['digest']==fingerprint(cache['cases'])
             and [r['key'] for r in cache['cases']]==keys, 'Damaged prior answers.')
        for j,r in enumerate(cache['cases']):
            hits[i+j] = r
    return [hits[i] for i in pick(len(refs))]


def invoke(opts, action, adapter, options, timeout=1200):
    args = [sys.executable,'-B',GENERATE,action,'--device',opts.device,'--base',opts.base,
            '--initial' if action=='train' else '--adapter',adapter,*options]
    output = subprocess.check_output(list(map(str,args)),timeout=timeout)
    result = json.loads(output.splitlines()[-1])
    need(result.get('kind')=='done', 'Incomplete branch operation.')
    return result


def examples(rows, questions_only=False, task=TASK):
    lines = []
    for r in rows:
        item = dict(prompt=chat(task,r['question']))
        if not questions_only:
            item['completion'] = r['answer']
        lines.append(json.dumps(item,ensure_ascii=False)+'\n')
    return ''.join(lines).encode()


def fit(opts, choice, course, identity, spec):
    adapter, model = choice
    name = model['name']
    out = opts.out/name
    contents = {key:examples(rows,task=spec.task) for key,rows in [
        ('train',spec.rotation(course['train'],name)),('validation',course['validation'])]}
    data = {k:sha256(raw).hexdigest() for k,raw in contents.items()}
    if not out.exists():
        with TemporaryDirectory(dir=opts.out) as d:
            temp = Path(d)
            cmd = ['--out',temp/'adapter']
            for k,v in SETTINGS.items():
                cmd.extend(['--'+k,str(v)])
            for k,raw in contents.items():
                path = temp/(k+'.jsonl')
                path.write_bytes(raw)
                cmd.extend(['--'+k,path])
            result = invoke(opts,'train',adapter,cmd,timeout=3600)
            private_file(temp/'adapter'/'study.json',dict(fingerprint=identity,result=result))
            os.rename(temp/'adapter',out)
    need(not out.is_symlink(), 'Unexpected output directory.')
    state = read(out/'study.json')
    result = state['result']
    snapshot = read(out/'generative.json')
    need(state['fingerprint']==identity and result['steps']==spec.train//SETTINGS['batch']
         and result['trainRows']==spec.train and result['validationRows']==spec.validation and snapshot['parent']==model['weights']
         and snapshot['weights']==sha(out/'adapters.safetensors')!=model['weights']
         and snapshot['config']==sha(out/'adapter_config.json')==model['config']
         and snapshot['base']['model.safetensors']==MODEL and snapshot['epoch']==1
         and snapshot['seed']==SETTINGS['seed'] and read(out/'state'/'data.json')==data,
         'Unexpected weights, recipe or input bytes.')
    return out, dict(weights=snapshot['weights'], splits=data,
                     **{k:result[k] for k in ('steps','trainTokens','validationTokens','baseLoss','validationLoss')})


def language_batch(opts, adapter, tag, rows, identity, spec):
    path = opts.out/(tag+'.json')
    digest = fingerprint([identity,tag,sha(adapter/'adapters.safetensors'),[r['key'] for r in rows]])
    if not path.exists():
        with TemporaryDirectory(dir=opts.out) as d:
            questions = Path(d)/'questions.jsonl'
            questions.write_bytes(examples(rows,questions_only=True,task=spec.task))
            answers = invoke(opts,'predict',adapter,['--max-tokens',spec.limit,'--prompts',questions])
            # Materialize this batch's references only after its predictions.
            references = Path(d)/'references.jsonl'
            references.write_bytes(examples(rows,task=spec.task))
            scores = invoke(opts,'assess',adapter,['--examples',references])['rows']
        cases = []
        for row,text,n,score in zip(rows,answers['predictions'],answers['tokens'],scores,strict=True):
            need(0 <= n <= spec.limit and not answers['trimmed'], 'Check generation length.')
            cases.append(dict(**spec.measure(row,text), **score, capped=n==spec.limit,
                              **({'text':text} if opts.keep_drafts else {})))
        save(path,dict(id=digest,digest=fingerprint(cases),cases=cases))
    saved = read(path)
    need(saved['id']==digest and saved['digest']==fingerprint(saved['cases'])
         and [r['id'] for r in saved['cases']]==[r['key'] for r in rows],
         'Check cached language measurements.')
    return saved['cases']


def report(rows):
    extra = {}
    if rows and 'both' in rows[0]:
        extra = dict(cues=sum(r['first']+r['second'] for r in rows),
                     both=sum(r['both'] for r in rows), completeBoth=sum(r['both'] and not r['capped'] for r in rows))
    return dict(**totals(rows),**extra,capped=sum(r['capped'] for r in rows),
                languages={lang:totals([r for r in rows if r['lang']==lang]) for lang in LANG})


def trial(opts, choice, course, prior, identity, spec):
    adapter, meta = choice
    name = meta['name']
    print('Fitting',name,flush=True)
    child, training = fit(opts,choice,course,identity,spec)
    runs = []
    for stage, model in [('before',adapter),('after',child)]:
        rows = []
        size = 6 if opts.writing else 18
        for i in range(0,len(course['test']),size):
            tag = f'{name}-{stage}-{i:03d}'
            print(tag,flush=True)
            rows.extend(language_batch(opts,model,tag,course['test'][i:i+size],identity,spec))
        runs.append(rows)
    before, after = runs
    results = {}
    for task, (refs,base) in prior.items():
        tag = f'{name}-recall-{task}'
        print(tag,flush=True)
        current = batch(opts,child,task,refs,tag,fingerprint([identity,training]))
        results[task] = dict(before=summarize(task,base,base), after=summarize(task,current,base))
    need(sha(child/'adapters.safetensors')==training['weights']
         and sha(adapter/'adapters.safetensors')==meta['weights'], 'Model changed during evaluation.')
    print(name,totals(before),totals(after),flush=True)
    return dict(name=name, parent=meta['weights'], training=training, before=report(before), after=report(after),
                matches=changes(before,after), retention=results)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--course',type=Path,help='A verified Aya course file.')
    mode.add_argument('--writing',type=Path,help='Directory with the two pinned writing files.')
    parser.add_argument('--keep-drafts',action='store_true',help='Keep private answer text beside the scores.')
    parser.add_argument('--runtime',type=Path,default=Path('runtime'))
    parser.add_argument('--home',type=Path,default=Path(os.getenv('SPYRM_HOME','.spyrm')))
    parser.add_argument('--exam',type=Path,help='Completed exam from crew_exam.py for the same weights.')
    parser.add_argument('--base',type=Path)
    parser.add_argument('--device',choices=('cpu','gpu'),default='cpu' if sys.platform.startswith('linux') else 'gpu')
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--plan',action='store_true',help='Validate course, frozen models and any supplied exam.')
    opts = parser.parse_args()
    os.umask(0o077)
    opts.keep_text = False
    opts.base = opts.base or Path(os.getenv('SPYRM_WORLD_BASE',opts.runtime/'qwen2.5'))
    if not opts.plan and not opts.exam:
        parser.error('Complete crew_exam.py first and supply --exam.')
    exclusions = [opts.home,opts.base,SCRIPTS.parent/'public']+([opts.exam] if opts.exam else [])
    need(not opts.out.is_symlink() and
         all(not opts.out.resolve().is_relative_to(p.resolve()) for p in exclusions),
         'Use a new private directory, separate from the lab, exam and public files.')
    need(sha(opts.base/'model.safetensors')==MODEL, 'Use the same base checkpoint.')
    spec, course = curriculum(opts)
    need(len(course['validation'])==spec.validation and len(course['test'])==spec.test)
    test = pack(opts.runtime)
    prompts = {normalized(row.get('question') or row['prompt']) for rows in test.values() for row in rows}
    extra = [row for rows in course.values() for row in rows]
    need(not prompts.intersection(normalized(r['question']) for r in extra), 'Course and prior exam overlap.')
    choices = selections(opts.home/'generations')
    for adapter, meta in choices[1:]:
        check_unseen(adapter,test)
        check_unseen(adapter,{spec.source:extra})
        members = spec.rotation(course['train'],meta['name'])
        print(meta['name'],meta['cycle'],meta['weights'][:12],len(members),'rows',flush=True)
    files=CODE+(('notebook_data.py','writing_study.py') if opts.writing else ())
    code = {k:sha(SCRIPTS/k) for k in files}
    models = [m for _,m in choices]
    prior = {}
    previous = None
    if opts.exam:
        previous = check_plan(opts,models,code)
        for name in MEMBERS:
            prior[name] = {task:([refs[i] for i in pick(len(refs))],
                                  prior_rows(opts,task,name,refs,previous)) for task,refs in test.items()}
    plan = dict(format=1, course=spec.digest, keepDrafts=opts.keep_drafts, code=code, device=opts.device, models=models, settings=SETTINGS,
                oldExam=previous, limit=spec.limit, retention={k:pick(v) for k,v in COUNTS.items()})
    identity = fingerprint(plan)
    print(spec.test,spec.task,'prompts before and after, 112 retention prompts each.',identity,flush=True)
    if opts.plan:
        return
    detector()
    if opts.out.exists():
        need(read(opts.out/'plan.json')==plan, 'Use a fresh directory for a different plan.')
    else:
        opts.out.mkdir(mode=0o700,parents=True)
        save(opts.out/'plan.json',plan)
    target = opts.out/'report.json'
    need(not target.exists(), 'This study is already complete.')
    runs = [trial(opts,choice,course,prior[choice[1]['name']],identity,spec) for choice in choices[1:]]
    save(target,dict(fingerprint=identity,course=spec.digest,prior=previous,inputs=spec.test,
                     retainedInputs=112,train=spec.train,validation=spec.validation,settings=SETTINGS,runs=runs))


if __name__=='__main__':
    main()
