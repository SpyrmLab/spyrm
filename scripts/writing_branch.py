"""Repeat one recorded practice block when resuming a personal writing checkpoint.

The original no-repeats study in language_branch.py is unchanged. Here, each
parent must have exactly its logged lesson in its history, or no writing lesson.
Validation, the new exam and all seven old exams must still be entirely new.
SPDX-License-Identifier: MIT
"""
import argparse
from hashlib import sha256
import os
from pathlib import Path
import sys
import unicodedata

from crew_exam import COUNTS, SCRIPTS, check_unseen, fingerprint, pack, prompt, selections
from field_benchmark import MEMBERS, MODEL, sha
from language_branch import (CODE, SETTINGS, check_plan, curriculum, pick,
                             prior_rows, read, save, trial)
from language_data import need, normalized
from language_study import detector


def history(adapter, meta, course, exam):
    """Check all tests and match the replay block to engine/members.mjs, zero-based."""
    check_unseen(adapter, exam)
    check_unseen(adapter, {'writing':course['validation'] + course['test']})
    record = read(adapter.parent/'status.json')
    auto = record['auto']
    visit = auto['visit']
    need(auto['track']=='member' and auto['task']==meta['name'] and auto['cycle']==meta['cycle']
         and type(visit) is int and visit>=0, 'Check practice history.')
    count = auto.get('notebookCount',0)
    need(type(count) is int and count in (0,4) and (visit>=7 or not count), 'Check the lesson size.')
    expected = []
    if count:
        lap, block = divmod(visit-7,3)
        seat = (MEMBERS.index(meta['name'])+lap)%len(MEMBERS)
        start = (block*len(MEMBERS)+seat)*4
        expected = list(range(start,start+4))
    salt = record.get('seenKey') or record['id']
    used = set(record['seen'])
    repeated = []
    for i,row in enumerate(course['train']):
        text = unicodedata.normalize('NFKC', prompt('writing',row)).lower()
        if sha256((salt+' '+' '.join(text.split())).encode()).hexdigest() in used:
            repeated.append(i)
    need(repeated==expected, 'History differs from the scheduled writing block.')
    return dict(visit=visit, repeated=repeated)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--writing',type=Path,required=True)
    parser.add_argument('--keep-drafts',action='store_true')
    parser.add_argument('--runtime',type=Path,default=Path('runtime'))
    parser.add_argument('--home',type=Path,default=Path(os.getenv('SPYRM_HOME','.spyrm')))
    parser.add_argument('--exam',type=Path,required=True)
    parser.add_argument('--base',type=Path)
    parser.add_argument('--device',choices=('cpu','gpu'),default='cpu' if sys.platform.startswith('linux') else 'gpu')
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--plan',action='store_true')
    opts = parser.parse_args()
    os.umask(0o077)
    opts.keep_text = False
    opts.base = opts.base or Path(os.getenv('SPYRM_WORLD_BASE',opts.runtime/'qwen2.5'))
    exclusions = [opts.home,opts.base,opts.writing,opts.exam,SCRIPTS.parent/'public']
    need(not opts.out.is_symlink() and
         all(not opts.out.resolve().is_relative_to(p.resolve()) for p in exclusions),
         'Use a separate private directory outside the lab, inputs and public files.')
    need(sha(opts.base/'model.safetensors')==MODEL, 'Use the same base checkpoint.')
    spec, course = curriculum(opts)
    need(len(course['train'])==spec.train and len(course['validation'])==spec.validation
         and len(course['test'])==spec.test, 'Incomplete writing course.')
    test = pack(opts.runtime)
    prompts = {normalized(row.get('question') or row['prompt']) for rows in test.values() for row in rows}
    extra = {normalized(r['question']) for rows in course.values() for r in rows}
    need(len(extra)==108 and not prompts.intersection(extra), 'Course or prior exam overlap.')
    choices = selections(opts.home/'generations')
    replay = {}
    for adapter, meta in choices[1:]:
        name = meta['name']
        replay[name] = history(adapter,meta,course,test)
        members = spec.rotation(course['train'],name)
        print(name,meta['cycle'],len(members),'rows',replay[name],flush=True)
    files = CODE+('notebook_data.py','writing_study.py','writing_branch.py','../engine/members.mjs')
    code = {k:sha(SCRIPTS/k) for k in files}
    models = [m for _,m in choices]
    previous = check_plan(opts,models,code)
    prior = {name:{task:([refs[i] for i in pick(len(refs))],
                         prior_rows(opts,task,name,refs,previous)) for task,refs in test.items()}
             for name in MEMBERS}
    plan = dict(format=1,course=spec.digest,keepDrafts=opts.keep_drafts,code=code,device=opts.device,
                models=models,settings=SETTINGS,practice=replay,oldExam=previous,limit=spec.limit,
                retention={k:pick(v) for k,v in COUNTS.items()})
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
                     retainedInputs=112,train=spec.train,validation=spec.validation,settings=SETTINGS,
                     practice=replay,runs=runs))


if __name__=='__main__':
    main()
