"""Run a paired CPU comparison on a nine-language slice of Aya.
Usage and limitations are in docs/language-study.md. SPDX-License-Identifier: MIT
"""
from collections import defaultdict
from hashlib import sha256
from importlib.metadata import version
from functools import lru_cache
from pathlib import Path
import argparse
import json
import math
import os
import random
import subprocess
import unicodedata

from field_benchmark import MODEL, SEEDS, chat, fit, prepare, recipe, save, sha
from field_predict import native, read_adapter
from field_scores import REV, assess
from language_data import LANG, DIGEST, need, normalized, verify

TASK = 'aya-dialogue'
ENGINES = ('spyrm', 'pythia')
TOKEN_RECORD = 'ab0566a12c731b634b9b811d959e906565f176ee880441fdeb1ee93ac96f4ba5'
METRICS = ('nll', 'matched', 'unknown', 'loop', 'copy')
LIMIT = recipe(False, TASK)[TASK]['limit']


@lru_cache(1)
def detector():
    from lingua import LanguageDetectorBuilder
    need(version('lingua-language-detector') == '2.1.1', 'Use lingua-language-detector==2.1.1.')
    return (LanguageDetectorBuilder.from_all_languages().with_low_accuracy_mode()
            .with_minimum_relative_distance(.1).build())


def detect(text):
    text = unicodedata.normalize('NFKC', text.strip())
    if sum(c.isalpha() for c in text) < 15:
        return None
    lang = detector().detect_language_of(text)
    return lang.iso_code_639_1.name.lower() if lang else None


def diagnostics(ref, text, classify=detect):
    """Text checks are independent of the reference answer. A flag is not a grade."""
    text = text.strip()
    code = classify(text)
    flat = normalized(text)
    chunks = [flat[i:i+12] for i in range(len(flat)-11)]
    loop = len(flat) >= 36 and 1-len(set(chunks))/len(chunks) > .25
    return dict(id=ref['key'], lang=ref['lang'], hash=sha256(text.encode()).hexdigest(),
                detected=code, matched=code == ref['lang'], unknown=code is None,
                letters=sum(c.isalpha() for c in text), loop=loop,
                copy=bool(flat) and flat == normalized(ref['question']))


def totals(rows):
    n = sum(row['tokens'] for row in rows)
    need(n > 0 and all(r['tokens'] > 0 and math.isfinite(r['nll']) and r['nll'] >= 0 for r in rows))
    return dict(count=len(rows), targetTokens=n, nll=round(sum(r['nll'] for r in rows)/n, 7),
                **{k: sum(r[k] for r in rows) for k in METRICS if k != 'nll'})


def gaps(runs, rounds=5000):
    """Stratified paired bootstrap. A question and both seeds stay together."""
    selected = {(r['engine'],r['seed']):r['cases'] for r in runs if r['seed']}
    need(set(selected) == {(e,s) for e in ENGINES for s in SEEDS} and
         sum(1 for r in runs if r['seed']) == len(selected))
    strata = defaultdict(list)
    seen = set()
    for cases in zip(*selected.values(), strict=True):
        first = cases[0]
        need(first['id'] not in seen and
             len({(r['id'],r['lang'],r['tokens']) for r in cases}) == 1, 'Mismatched held-out targets.')
        seen.add(first['id'])
        values = [sum((1 if engine=='spyrm' else -1)*r[k] for (engine,_),r in zip(selected,cases)) / len(SEEDS)
                  for k in METRICS]
        strata[first['lang']].append([first['tokens'], *values])
    def means(rows):
        sums = [sum(column) for column in zip(*rows)]
        return [sums[1]/sums[0]] + [n/len(rows) for n in sums[2:]]
    rng = random.Random(29)
    obs = means([r for rows in strata.values() for r in rows])
    samples = [means([r for rows in strata.values() for r in rng.choices(rows,k=len(rows))])
               for _ in range(rounds)]
    output = {}
    for index,metric in enumerate(METRICS):
        boot = sorted(s[index] for s in samples)
        output[metric] = dict(delta=round(obs[index],7),low=round(boot[int(.025*rounds)],7),
                              high=round(boot[int(.975*rounds)],7))
    return output


def prepare_rows(args, folder, data):
    folder.mkdir(exist_ok=True, parents=True)
    prepare(args.base, args.pythia, folder, TASK, data, False)
    need(sha(folder/'tokens.json') == TOKEN_RECORD, 'Token alignment differs.')
    record = json.loads((folder/'tokens.json').read_bytes())
    return {key:sum(r[key] for r in record) for key in ('context','target')}


def training(args, folder, data, engine, seed):
    if not seed:
        return None
    spec = fit(args, folder, TASK, data, engine, seed)
    need(spec['selectedStep'] == spec['meta']['steps'] == 108 and
         spec['meta']['train'] == sha(folder/'train.jsonl') and
         spec['meta']['validation'] == sha(folder/'validation.jsonl'))
    return spec


def generate(args, folder, rows, engine, seed):
    path, checkpoint = read_adapter(folder, TASK, engine, seed)
    options = ['--adapter', path] if path else []
    native(args, folder, TASK, TASK, engine, seed, options, checkpoint, LIMIT,
           [chat(TASK, r['question']) for r in rows], [r['key'] for r in rows])


def score(args, folder, rows, engine, seed):
    _, checkpoint = read_adapter(folder, TASK, engine, seed)
    saved = json.loads((folder/f'{TASK}-{engine}-{seed}-answers.json').read_bytes())
    expected = dict(task=TASK, engine=engine, seed=seed, source=TASK, checkpoint=checkpoint, lessons=DIGEST, limit=LIMIT)
    need(saved['meta'] == expected and saved['keys'] == [r['key'] for r in rows])
    values = assess(args, TASK, rows, engine, seed, saved['answers'])
    cases = []
    for ref, text, loss in zip(rows, saved['answers'], values['rows'], strict=True):
        cases.append(dict(**diagnostics(ref, text), nll=loss['nll'], tokens=loss['tokens']))
    return dict(engine=engine, seed=seed, checkpoint=checkpoint, parity=values['parity'],
                summary=totals(cases), languages={code:totals([r for r in cases if r['lang']==code])
                                               for code in LANG}, cases=cases)


def report(args, folder, data, tokens):
    rows = data['test']
    fitted, runs = [], []
    for engine in ENGINES:
        for seed in (0, *SEEDS):
            if seed:
                # Never start training while building a report.
                need((folder/f'{engine}-{seed}.json').is_file(), 'Finish both engines first.')
                fitted.append(training(args,folder,data,engine,seed))
            result = score(args,folder,rows,engine,seed)
            runs.append(result)
            print(engine,seed,result['summary'],flush=True)
    refs = [diagnostics(r,r['answer']) for r in rows]
    parity = sum(a['hash'] == b['hash'] for a,b in zip(runs[0]['cases'],runs[3]['cases'],strict=True))
    return dict(format=1, expectedRevision=REV, base=MODEL, course=DIGEST, alignment=TOKEN_RECORD,
                promptCount=len(rows), answers=sum(len(r['cases']) for r in runs), tokens=tokens,
                detector='lingua-language-detector 2.1.1 low accuracy 0.10', baseSame=parity,
                references={code:{k:sum(row[k] for row in refs if row['lang']==code) for k in METRICS[1:]}
                            for code in LANG}, training=fitted, runs=runs, paired=gaps(runs))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('action',choices=('align','run','report'))
    p.add_argument('--course',type=Path,required=True)
    p.add_argument('--work',type=Path,required=True)
    p.add_argument('--base',type=Path,default=Path('runtime/qwen2.5'))
    p.add_argument('--pythia',default='pythia')
    p.add_argument('--engine',choices=ENGINES)
    args = p.parse_args()
    if args.action=='run' and not args.engine:
        p.error('Choose one engine per run.')
    args.extended = False
    os.umask(0o077)
    need(sha(args.base/'model.safetensors') == MODEL, 'Model differs.')
    if args.action=='align' or args.engine=='pythia':
        actual = subprocess.check_output([args.pythia,'--version'], text=True,timeout=20).strip()
        need(actual=='pythia 1.3.1', 'Use the documented Pythia 1.3.1 CLI.')
    data = verify(args.course.read_bytes())
    folder = args.work/TASK
    tokens = prepare_rows(args,folder,data)
    if args.action=='align':
        print('Verified 216 training and 36 validation rows',tokens)
    elif args.action=='run':
        for seed in (0, *SEEDS):
            training(args,folder,data,args.engine,seed)
            generate(args,folder,data['test'],args.engine,seed)
    else:
        out = args.work/'languages.json'
        need(not out.exists(), 'Preserve the existing report.')
        save(out,report(args,folder,data,tokens))


if __name__=='__main__':
    main()
