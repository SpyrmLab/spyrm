"""Matched long writing on 24 fresh, human requests. SPDX-License-Identifier: MIT

All output checks are diagnostics. They can reject a good paraphrase or
accept nonsense. The training and generation commands never receive them.
"""
import argparse
from collections import Counter
import json
from pathlib import Path
import os
import re
import subprocess
import unicodedata

from field_benchmark import MODEL, SEEDS, chat, fit, lesson_hash, prepare, recipe, save, sha
from field_predict import native, read_adapter
from field_scores import REV, assess
from language_study import diagnostics, detector, gaps, totals
from notebook_data import PRACTICE, EXAM, require, splits

TASK = 'writing-notes'
TOKEN_RECORD = '982fb4af7e0459dd45689674cad5341587ea2abb6356f2224c7a8c37ac6562eb'
LIMIT = recipe(False, TASK)[TASK]['limit']
ENGINES = ('spyrm', 'pythia')
KEYS = [item[0] for item in splits()['test']]


def material(root):
    groups = {}
    for name, spec, parts in [('writing-lessons', PRACTICE, ['train']),
                              ('writing-tests', EXAM, ['validation', 'test'])]:
        path = root/(name+'.json')
        require(path.is_file() and not path.is_symlink() and path.stat().st_size == spec[0]
                and sha(path) == spec[1], 'Check the pinned writing files.')
        payload = json.loads(path.read_bytes())
        for part in parts:
            groups[part] = payload[part]
            require([(r['key'], r['lang']) for r in groups[part]] == splits()[part])
    return groups


def cues(key, text):
    """Two predeclared, literal checks per task. They never read a reference."""
    require(key in KEYS, 'Missing writing criteria.')
    i = KEYS.index(key)
    s = unicodedata.normalize('NFKC', text).strip().casefold().replace('\r\n','\n')
    if not s:
        return False, False

    def has(pattern):
        return bool(re.search(pattern, s))

    def numbers(up_to, groups=1):
        # Ordered lists only. A bullet list can be valid but is not counted here.
        values = re.findall(r'(?m)^[ \t]*(?:[*#>-]+[ \t]*)?\(?(\d{1,3})[.)、:][* \t]*\S', s)
        return [int(n) for n in values] == list(range(1, up_to+1))*groups

    if i == 0:
        return has(r'iron\s*chef') and has(r'robot'), has(r'\b(?:five|5)\b') and has(r'cuisin')
    if i == 1:
        return has(r'\blaura\b') and has(r'\bjorge\b'), has(r'barcelona') and has(r'caf[ée]')
    if i == 2:
        return has(r'licorne'), has(r'journal|quotidien|gazette') and has(r'camion')
    if i == 3:
        return has(r'kinder|schule|schüler|schueler|schulk|einfach'), has(r'spin|feld|elektron|dipol')
    if i == 4:
        return has(r'campfire\s+coffee'), has(r'outdoor|trail|woods|wilder|mountain|adventur|hiking|camping')
    if i == 5:
        return has(r'\b(?:2|dos)\s+(?:jugador|persona)') and has(r'carta|baraja|naipe'), has(
            r'marítim|barco|navega|naval|pirata|puerto|océano|marin|\bmar\b')
    if i == 6:
        return has(r'climat') and has(r'serre|carbone|co2|réchauffement'), numbers(10)
    if i == 7:
        return has(r'\b(?:drei|3)(?:\s+(?:und|sowie)\s+|\s*[- ]?l)') and has(r'\b(?:fünf|5)\s*[- ]?l'), has(r'\b(?:vier|4)\s*[- ]?l')
    if i == 8:
        return has(r'fluffball') and has(r'\b(?:cat|kitten|feline)\b'), has(r'magic|spell|wizard') and has(
            r'\b(?:fire|ice|wind|lightning|plant|stone)\b')
    if i == 9:
        return has(r'gat[oa]|felin'), numbers(3)
    if i == 10:
        return has(r'じゃんけん|ジャンケン|グー|チョキ|パー'), has(r'確率|確かさ') and has(r'1\s*/\s*3|三分の一|3分の1|33[.％%]')
    if i == 11:
        return has(r'세미\s*콜론|쌍반점|semicolon'), has(r'[a-z]{2,}\s*;\s*[a-z]{2,}')
    if i == 12:
        return has(r'\b(?:i|my|me|myself)\b'), has(r'\bpark\b') and has(r'dog|sniff|paw|bark|wag|tail|fur|leash')
    if i == 13:
        return has(r'positiv') and has(r'negativ'), numbers(10, 2)
    if i == 14:
        return has(r'月'), has(r'ロボット|整地|着陸|平ら')
    if i == 15:
        return has(r'비눗?방울|거품'), has(r'표면\s*장력')
    if i == 16:
        return not has(r'\bthe\b') and has(r'\bbeep\s+boop\b'), has(r'hammer') and has(r'sorry|apolog|forgive')
    if i == 17:
        return has(r'm[eé]xico'), has(r'familia|papá|mamá|padres|queridos|herman')
    if i == 18:
        return has(r'写作|描写|修辞|比喻|手法|描寫|寫作'), has(r'反[讽諷]|[讽諷]刺')
    if i == 19:
        return has(r'keledai') and has(r'garam'), len(re.split(r'\n[ \t]*\n+', s)) == 3
    if i == 20:
        speakers = set(re.findall(r'(?m)^[ \t*]*([a-z][a-z \'.-]{0,38})[*]*:', s))
        return len(speakers) >= 2, has(r'\b(?:but|however|disagree|yet|instead|wrong|whereas)\b')
    if i == 21:
        return has(r'perro|mascota|canin') and has(r'playa|arena|mar\b|agua'), numbers(10)
    if i == 22:
        return has(r'角度|入射角|直射|斜射|投射|高度角'), has(r'[距远遠近]') and has(r'温度|溫度|[热熱]')
    if i == 23:
        return has(r'ikan') and has(r'terbang|torani|exocoetidae'), has(r'laut|samud|perairan') and has(
            r'sirip|meluncur|melayang')
    raise ValueError('Update writing diagnostics.')


def label(row, text):
    first, second = cues(row['key'], text)
    return dict(**diagnostics(row, text), first=first, second=second, both=first and second)


def summary(cases):
    require(cases and [r['id'] for r in cases] == KEYS)
    return dict(**totals(cases), cues=sum(int(r['first'])+int(r['second']) for r in cases),
                both=sum(r['both'] for r in cases), letters=sum(r['letters'] for r in cases))


def align(args, folder, data):
    folder.mkdir(exist_ok=True, parents=True)
    prepare(args.base, args.pythia, folder, TASK, data)
    require(sha(folder/'tokens.json') == TOKEN_RECORD, 'Different tokens or supervision mask.')
    rows = json.loads((folder/'tokens.json').read_bytes())
    return {key:sum(r[key] for r in rows) for key in ('context','target')}


def fit_one(args, folder, data, engine, seed):
    result = fit(args, folder, TASK, data, engine, seed)
    require(result['selectedStep'] == result['meta']['steps'] == 36)
    return result


def run(args, folder, course):
    rows = course['test']
    engine = args.engine
    for seed in (0, *SEEDS):
        if seed:
            fit_one(args, folder, course, engine, seed)
        path, digest = read_adapter(folder, TASK, engine, seed)
        opts = ['--adapter', path] if path else []
        native(args, folder, TASK, TASK, engine, seed, opts, digest, LIMIT,
               [chat(TASK, r['question']) for r in rows], KEYS)


def score(args, folder, rows, engine, seed):
    _, digest = read_adapter(folder, TASK, engine, seed)
    saved = json.loads((folder/f'{TASK}-{engine}-{seed}-answers.json').read_bytes())
    meta = dict(task=TASK, engine=engine, seed=seed, source=TASK, checkpoint=digest,
                lessons=lesson_hash(TASK), limit=LIMIT)
    require(saved['meta'] == meta and saved['keys'] == KEYS and len(saved['answers']) == len(KEYS))
    stats = assess(args, TASK, rows, engine, seed, saved['answers'])
    if seed and engine == 'pythia':
        require(stats['parity'] == [True]*3, 'Converted checkpoint did not reproduce native prefixes.')
    cases = []
    for r, text, loss in zip(rows, saved['answers'], stats['rows'], strict=True):
        cases.append(dict(**label(r, text), nll=loss['nll'], tokens=loss['tokens']))
    return dict(engine=engine, seed=seed, checkpoint=digest, parity=stats['parity'],
                summary=summary(cases), cases=cases)


def report(args, folder, data, tokens):
    detector()
    training, runs = [], []
    for engine in ENGINES:
        for seed in (0,*SEEDS):
            if seed:
                require((folder/f'{engine}-{seed}.json').is_file(), 'Run both engines first.')
                training.append(fit_one(args, folder, data, engine, seed))
            result = score(args, folder, data['test'], engine, seed)
            runs.append(result)
            print(engine, seed, result['summary'], flush=True)
    refs = [label(r,r['answer']) for r in data['test']]
    reference = {k:sum(r[k] for r in refs) for k in ('matched','unknown','loop','copy','both')}
    reference['cues'] = sum(r['first']+r['second'] for r in refs)
    return dict(format=1, expectedRevision=REV, base=MODEL, course=lesson_hash(TASK),
                alignment=TOKEN_RECORD, tokens=tokens, prompts=len(KEYS), answers=len(KEYS)*len(runs),
                references=reference, languages=dict(Counter(r['lang'] for r in refs)),
                training=training, runs=runs, paired=gaps(runs))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('action', choices=('align','run','report'))
    p.add_argument('--base', type=Path, default=Path('runtime/qwen2.5'))
    p.add_argument('--runtime', type=Path, default=Path('runtime'))
    p.add_argument('--work', type=Path, required=True)
    p.add_argument('--pythia', default='pythia')
    p.add_argument('--engine', choices=ENGINES)
    args = p.parse_args()
    args.extended = False
    os.umask(0o077)
    if args.action == 'run' and not args.engine:
        p.error('Choose a native engine.')
    require(sha(args.base/'model.safetensors') == MODEL, 'Different base model.')
    if args.action == 'align' or args.engine == 'pythia':
        version = subprocess.check_output([args.pythia,'--version'],text=True,timeout=20).strip()
        require(version == 'pythia 1.3.1', 'Use Pythia 1.3.1.')
    course = material(args.runtime)
    folder = args.work/TASK
    tokens = align(args, folder, course)
    if args.action == 'align':
        print('Verified all 84 training and validation pairs.', tokens)
    elif args.action == 'run':
        run(args, folder, course)
    else:
        out = args.work/'writing-report.json'
        require(not out.exists(), 'Preserve the existing report.')
        save(out, report(args, folder, course, tokens))


if __name__ == '__main__':
    main()
