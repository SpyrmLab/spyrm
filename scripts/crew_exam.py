"""Read-only exam of the six actual language adapters and their frozen base.

Run on a private host, separate from the matched CPU benchmark. No network,
sampling from user data, optimizer updates, checkpoint changes or model picks.
SPDX-License-Identifier: MIT
"""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
import unicodedata
from tempfile import TemporaryDirectory
from field_benchmark import (MEMBERS, MODEL, LESSONS, DIALOGUE, LIST_SHA, MEMBER_TEST,
                             HOT_TEST, TRANSFER, GENERATE, sha, chat)
from field_scores import grade
from member_benchmark import reading_score
from corpus import check_pack

SCRIPTS = Path(__file__).resolve().parent
SOURCES = {'lessons': LESSONS, 'dialogue-tests': DIALOGUE, 'list-tests': LIST_SHA,
           'member-tests': MEMBER_TEST, 'bridge-tests': HOT_TEST, 'transfer': TRANSFER}
BUDGETS = dict(brief=192, lists=192, math=512, external=512,
               reading=64, writing=768, dialogue=768)
COUNTS = dict(brief=112, lists=32, math=192, external=48, reading=128, writing=48, dialogue=32)
PROSE = ('writing', 'dialogue')
MEASURES = dict(brief='format', lists='exact', math='number', external='exact',
                reading='exact', writing='prose', dialogue='prose')


def check(ok, message):
    if not ok:
        raise ValueError(message)


def pack(root):
    files = {}
    for name, digest in SOURCES.items():
        path = root / (name+'.json')
        check(not path.is_symlink() and sha(path) == digest, 'Check the held-out '+name+' pack.')
        files[name] = json.loads(path.read_bytes())
    check_pack(root)
    members = files['member-tests']
    study = files['lessons']
    groups = {key: spec['test'][:] for key, spec in study['lessons'].items()}
    groups['external'] = study['external'][:]
    groups['dialogue'] = files['dialogue-tests']['lessons']['dialogue']['test'][:]
    for task, rows in files['transfer']['test'].items():
        groups[task].extend(rows)
    groups['writing'].extend(members['writing'])
    groups['reading'] = members['reading']['id'] + members['reading']['ko'] + files['bridge-tests']['test']
    groups['lists'] = files['list-tests']['lessons']['lists']['test']
    check({k: len(v) for k, v in groups.items()} == COUNTS, 'Unexpected exam sizes.')
    return groups


def prompt(task, row):
    if task == 'external':
        return chat('writing', row['prompt'])
    return chat(task, row['question'])


def snapshot(root, name, state):
    """Use the same fallback as Echo Studio. Resolve and verify only team-owned adapters."""
    winner = state['champions'].get(name)
    key = winner or next((r['id'] for r in state['history']
                          if r.get('track') == 'member' and r.get('task') == name), None)
    check(key and re.fullmatch(r'[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}', key),
          'Finish a personal training round for '+name+'.')
    path = root / key
    adapter = path / 'adapter'
    files = (path/'status.json', adapter/'generative.json',
             adapter/'adapters.safetensors', adapter/'adapter_config.json')
    check(not path.is_symlink() and not adapter.is_symlink() and
          all(p.is_file() and not p.is_symlink() for p in files), 'Incomplete checkpoint.')
    run, meta = (json.loads(p.read_bytes()) for p in files[:2])
    info = run['auto']
    check(run['status'] == 'ready' and run['id'] == key and info['owner'] == 'team-v1' and
          info['track'] == 'member' and info['task'] == name and
          meta['format'] == 'spyrm-generative-1' and meta['base']['model.safetensors'] == MODEL and
          meta['weights'] == sha(files[2]) and meta['config'] == sha(files[3]),
          'Check adapter provenance for '+name+'.')
    return adapter, dict(name=name, cycle=info['cycle'], selected=bool(winner), focus=info['focus'],
                         weights=meta['weights'], config=meta['config'])


def selections(root):
    state = json.loads((root/'team.json').read_bytes())
    check(state.get('actor') is None, 'Wait for an idle language lab.')
    choices = [(None, dict(name='Base', weights=MODEL))]
    choices.extend(snapshot(root, name, state) for name in MEMBERS)
    return choices


def check_unseen(adapter, groups):
    record = json.loads((adapter.parent/'status.json').read_bytes())
    salt = record.get('seenKey') or record['id']
    used = set(record['seen'])
    check(used, 'Checkpoint has no example history.')
    for task, rows in groups.items():
        for row in rows:
            text = unicodedata.normalize('NFKC', prompt(task, row)).lower()
            key = hashlib.sha256((salt+' '+' '.join(text.split())).encode()).hexdigest()
            check(key not in used, 'Training or validation prompt found in the exam.')


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def measures(task, refs, texts):
    check(len(refs) == len(texts) and all(isinstance(t, str) for t in texts), 'Incomplete exam.')
    if task == 'lists':
        program = """import {listCheck} from '../engine/list-check.mjs'
import {readFileSync} from 'node:fs'
const rows=JSON.parse(readFileSync(0))
console.log(JSON.stringify(rows.map(([mode,ref,out])=>({exact:listCheck(mode,ref,out)}))))"""
        triples = [[r['mode'], r['answer'], t] for r, t in zip(refs, texts)]
        return json.loads(subprocess.check_output(['node', '--input-type=module', '-e', program],
                                                  cwd=SCRIPTS, input=json.dumps(triples).encode()))
    return [reading_score(r, t) if task == 'reading' else grade(task, r, t) for r, t in zip(refs, texts)]

def worker(opts, adapter, rows, task, reference=False):
    """Start a fresh inference process. Give references only to the later loss calculation."""
    with TemporaryDirectory(prefix='spyrm-exam-') as d:
        source = Path(d)/'batch.jsonl'
        args = [sys.executable, '-B', str(GENERATE), 'assess' if reference else 'predict',
                '--base', str(opts.base), '--device', opts.device]
        if adapter:
            args.extend(['--adapter', str(adapter)])
        with source.open('x', encoding='utf8') as output:
            for row in rows:
                request = {'prompt': prompt(task, row)}
                if reference:
                    request['completion'] = row['answer']
                print(json.dumps(request, ensure_ascii=False), file=output)
        if reference:
            args.extend(['--examples', str(source)])
        else:
            args.extend(['--prompts', str(source), '--max-tokens', str(BUDGETS[task])])
            if task in PROSE:
                args.append('--prose')
        result = json.loads(subprocess.check_output(args).splitlines()[-1])
        check(result.get('kind') == 'done', 'Incomplete batch.')
        return result


def compare(task, refs, answers, values=None):
    texts = answers['predictions']
    marks = measures(task, refs, texts)
    out = []
    for i, (ref, text, count, score) in enumerate(zip(refs, texts, answers['tokens'], marks, strict=True)):
        check(isinstance(count, int) and 0 <= count <= BUDGETS[task], 'Invalid token count.')
        row = dict(key=ref['key'], hash=fingerprint(text), capped=count == BUDGETS[task],
                   tokens=count, **score)
        if 'lang' in ref:
            row['lang'] = ref['lang']
        if 'kind' in ref:
            row['kind'] = ref['kind']
        if values is not None:
            v = values[i]
            check(math.isfinite(v['nll']) and v['nll'] >= 0 and v['tokens'] > 0, 'Invalid answer loss.')
            row.update(nll=v['nll'], targets=v['tokens'])
        out.append(row)
    return out


def summarize(task, rows, base):
    check([r['key'] for r in rows] == [r['key'] for r in base], 'Unpaired results.')
    metric = MEASURES[task]
    delta = [int(r[metric]) - int(b[metric]) for r, b in zip(rows, base)]
    summary = dict(count=len(rows), metric=metric, passed=sum(r[metric] for r in rows),
                   gained=delta.count(1), lost=delta.count(-1), capped=sum(r['capped'] for r in rows),
                   same=sum(r['hash'] == b['hash'] for r, b in zip(rows, base)))
    if task in PROSE:
        summary['nll'] = sum(r['nll'] for r in rows) / sum(r['targets'] for r in rows)
    if task in ('math', 'brief'):
        summary['strict'] = sum(r['exact'] for r in rows)
    return summary


def private_file(path, data):
    with path.open('x', encoding='utf8') as output:
        json.dump(data, output, allow_nan=False, ensure_ascii=False)
        output.write('\n')


def batch(opts, adapter, task, refs, tag, identity):
    """Only reuse a complete matching slice. Keep response text off disk by default."""
    file = opts.out/(tag+'.json')
    stamp = fingerprint([identity, tag, [r['key'] for r in refs]])
    if file.exists():
        check(not file.is_symlink(), 'Invalid cache path.')
        cache = json.loads(file.read_bytes())
        check(cache['stamp'] == stamp and cache['digest'] == fingerprint(cache['cases']) and
              [r['key'] for r in cache['cases']] == [r['key'] for r in refs], 'Changed cache.')
        return cache['cases']
    answers = worker(opts, adapter, refs, task)
    values = worker(opts, adapter, refs, task, True)['rows'] if task in PROSE else None
    cases = compare(task, refs, answers, values)
    if opts.keep_text:
        for row, text in zip(cases, answers['predictions'], strict=True):
            row['text'] = text
    with TemporaryDirectory(dir=opts.out) as tmp:
        path = Path(tmp)/'case.json'
        private_file(path, dict(stamp=stamp, digest=fingerprint(cases), cases=cases))
        os.link(path, file)
    return cases

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--runtime', type=Path, default=Path('runtime'))
    p.add_argument('--base', type=Path)
    p.add_argument('--home', type=Path, default=Path(os.getenv('SPYRM_HOME', '.spyrm')))
    p.add_argument('--out', type=Path, required=True)
    p.add_argument('--device', choices=('cpu','gpu'), default='cpu' if sys.platform.startswith('linux') else 'gpu')
    p.add_argument('--keep-text', action='store_true', help='Keep individual model responses in private files.')
    p.add_argument('--plan', action='store_true', help='Verify weights, tasks and checkpoints without decoding.')
    opts = p.parse_args()
    os.umask(0o077)
    opts.base = opts.base or Path(os.getenv('SPYRM_WORLD_BASE', opts.runtime/'qwen2.5'))
    opts.out = opts.out.absolute()
    home = opts.home/'generations'
    choices = selections(home)
    check(not opts.out.is_symlink() and not opts.out.resolve().is_relative_to(opts.home.resolve()) and
          not opts.out.resolve().is_relative_to(SCRIPTS.parent/'public'), 'Choose a separate private directory.')
    groups = pack(opts.runtime)
    for adapter, _ in choices[1:]:
        check_unseen(adapter, groups)
    subprocess.run([sys.executable, '-B', str(SCRIPTS/'setup-world.py'), '--verify', '--members',
                    '--runtime', str(opts.runtime), '--base', str(opts.base)], check=True)
    code = {name: sha(SCRIPTS/name) for name in ['crew_exam.py', 'generate.py', 'field_benchmark.py',
                                                 'member_benchmark.py', 'field_scores.py', '../engine/list-check.mjs']}
    plan = dict(format=1, device=opts.device, inputs=SOURCES, code=code, cases=COUNTS, limits=BUDGETS,
                keepText=opts.keep_text, models=[meta for _, meta in choices])
    identity = fingerprint(plan)
    count = sum(COUNTS.values())
    print(len(choices), 'models,', count, 'questions each.', identity, flush=True)
    for _, meta in choices[1:]:
        print(meta['name'], meta['cycle'], 'selected' if meta['selected'] else 'trial')
    if opts.plan:
        return
    header = opts.out/'plan.json'
    if opts.out.exists():
        check(header.is_file() and not header.is_symlink() and json.loads(header.read_bytes()) == plan,
              'Choose a new directory or resume with the original checkpoints and settings.')
    else:
        opts.out.mkdir(parents=True, mode=0o700)
        private_file(header, plan)
    check(not (opts.out/'report.json').exists(), 'This exam is already complete.')
    base = {}
    runs = []
    for adapter, meta in choices:
        name = meta['name']
        scores = {}
        for task in BUDGETS:
            rows = []
            for i in range(0, len(groups[task]), 16):
                tag = f'{name}-{task}-{i:03d}'
                print(tag, flush=True)
                if adapter:
                    check(sha(adapter/'adapters.safetensors') == meta['weights'], 'Checkpoint changed.')
                rows.extend(batch(opts, adapter, task, groups[task][i:i+16], tag, identity))
            if not adapter:
                base[task] = rows
            scores[task] = summarize(task, rows, base[task])
            print(name, task, scores[task], flush=True)
            if adapter:
                check(sha(adapter/'adapters.safetensors') == meta['weights'], 'Checkpoint changed.')
        runs.append(dict(**meta, scores=scores))
    private_file(opts.out/'report.json', dict(fingerprint=identity, inputs=count, answers=count*len(runs), runs=runs))


if __name__ == '__main__':
    main()
