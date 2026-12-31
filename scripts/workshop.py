"""Human requests for recurring individual training. SPDX-License-Identifier: MIT"""
from collections import Counter
from fractions import Fraction
import gzip
import json
import re

from dialogue_data import dump, eligible
from world_data import keyed, mathematics, normal, read_lines

WORKSHOP = (139665, '0ec0cf254c6772bd3b63f9f48c28046efbc17ecd3c7596b2bcd69fabd6827f9e')

# Only public row references are distributed. Every example uses the
# original request and human reply, without model-written instructions.
# OASST identifiers refer to the assistant row, zero-based.
WRITING = """
dolly-10208 oasst-en-12631 oasst-en-88038 dolly-2837 oasst-en-83731 oasst-en-2710
oasst-en-66154 oasst-en-19554 oasst-en-38039 oasst-en-38199 oasst-en-68570 oasst-en-87506
dolly-1309 dolly-2775 dolly-4435 dolly-6290 dolly-6629 dolly-10798
oasst-en-31289 oasst-en-31303 oasst-en-37509 oasst-en-77709 oasst-en-84806 oasst-en-84948
""".split()
REQUESTS = """
dolly-4152 oasst-en-25290 oasst-en-84586 dolly-9611 dolly-2130 oasst-en-50800
dolly-12344 dolly-5113 dolly-13377 oasst-en-75416 dolly-298 dolly-580
dolly-1633 dolly-3141 dolly-3415 dolly-3856 oasst-en-75800 dolly-239
dolly-4767 dolly-6566 dolly-10006 dolly-12314 dolly-12571 dolly-13010
""".split()
LANGUAGES = """
oasst-fr-14759 oasst-fr-22849 oasst-fr-29549 oasst-fr-56977 oasst-fr-81572 oasst-fr-88032
oasst-pt-BR-51974 oasst-pt-BR-66079 oasst-pt-BR-68682 oasst-pt-BR-68928 oasst-pt-BR-73618 oasst-pt-BR-83106
oasst-es-3483 oasst-es-7481 oasst-es-35711 oasst-es-35720 oasst-es-40356 oasst-es-42042
oasst-es-48950 oasst-es-53409 oasst-es-10803 oasst-es-4836 oasst-es-5151 oasst-es-5998
""".split()


def exact_operation(s):
    """Accept one annotated binary calculation and check both sides."""
    row = re.fullmatch(r'(-?\d+(?:\.\d+)?)([-+*/])(-?\d+(?:\.\d+)?)=(-?\d+(?:\.\d+)?)', s.replace(' ', ''))
    if not row or len(s) > 96:
        return
    a, sign, b, result = row.groups()
    x, y = Fraction(a), Fraction(b)
    if not y and sign == '/':
        return
    value = x + y if sign == '+' else x - y if sign == '-' else x*y if sign == '*' else x/y
    if value == Fraction(result):
        return value, sign


def problem_set(file, used):
    originals = list(read_lines(file))
    # The original and extended courses take the earliest 216 + 640
    # eligible rows. Also exclude each existing example explicitly.
    pool = [r for r in mathematics(file, 6500, set()) if r['key'] not in used]
    pool.sort(key=lambda row: keyed('workshop', row['key']))
    grouped = {k: [] for k in ('balances', 'rates', 'mixed')}
    for row in pool:
        raw = originals[int(row['key'].split('-')[1])]['answer']
        operations = re.findall(r'<<([^<>]+)>>', raw)
        if not 3 <= len(operations) <= 7 or raw.count('<<') != len(operations):
            continue
        checked = [exact_operation(op) for op in operations]
        if not all(checked) or checked[-1][0] != int(row['answer'].split('####')[-1].replace(',', '')):
            continue
        if len(row['question']) + len(row['answer']) > 1120:
            continue
        signs = {r[1] for r in checked}
        if len(signs) < 2:
            continue
        group = ('balances' if signs <= {'+', '-'} else
                 'rates' if '/' in signs else 'mixed')
        if len(grouped[group]) < 48:
            grouped[group].append(row)
        if all(len(v) == 48 for v in grouped.values()):
            return [r for block in zip(*grouped.values(), strict=True) for r in block]
    raise ValueError('Missing multi-step math examples.')


def workshop(raw, existing):
    wanted = set(WRITING + REQUESTS + LANGUAGES)
    if len(wanted) != 72:
        raise ValueError('Duplicated workshop rows.')
    used, seen = set(), set()
    def scan(value):
        if isinstance(value, dict):
            if 'key' in value:
                used.add(str(value['key']))
            prompt = value.get('prompt') or value.get('question')
            if isinstance(prompt, str):
                seen.add(normal(prompt))
            for v in value.values():
                scan(v)
        elif isinstance(value, list):
            for v in value:
                scan(v)
    for packet in existing:
        scan(json.loads(packet))
    # All instruction-following evaluation material stays outside training.
    seen.update(normal(r['prompt']) for r in read_lines(raw/'ifeval'))
    selected = {}
    def take(key, question, answer, lang):
        question, answer = question.strip(), answer.strip()
        text = question + '\n' + answer
        if (not question or not answer or key in used or normal(question) in seen or
                len(text) > 1810 or re.search(r'<\||\|>|\x00|@|https?://|www\.|\b\d{6,}\b', text, re.I)):
            raise ValueError('Invalid training pair ' + key)
        seen.add(normal(question))
        used.add(key)
        selected[key] = dict(key=key, question=question, answer=answer, lang=lang)

    for i, r in enumerate(read_lines(raw/'dolly')):
        key = 'dolly-' + str(i)
        if key in wanted:
            if r['context']:
                raise ValueError('Do not omit the original context.')
            take(key, r['instruction'], r['response'], 'en')

    prompts = {}
    with gzip.open(raw/'oasst.gz', 'rt', encoding='utf8') as data:
        for n, line in enumerate(data):
            r = json.loads(line)
            lang = r['lang']
            if not r.get('parent_id') and lang in ('en','es','fr','pt-BR') and eligible(r, 'prompter'):
                prompts[r['message_id']] = (lang, r['text'])
            key = f'oasst-{lang}-{n}'
            if key in wanted:
                source, prompt = prompts.pop(r['parent_id'])
                if source != lang or not eligible(r, 'assistant'):
                    raise ValueError('Expected an approved first-turn answer ' + key)
                take(key, prompt, r['text'], lang)
    if set(selected) != wanted:
        raise ValueError('Missing public workshop sources.')
    languages = [selected[k] for k in LANGUAGES]
    if Counter(r['lang'] for r in languages) != {'es': 12, 'fr': 6, 'pt-BR': 6}:
        raise ValueError('Unexpected language mix.')
    math = problem_set(raw/'gsmtrain', used)
    if len({normal(r['question']) for r in math} - seen) != 144:
        raise ValueError('Repeated math question.')
    return dump(dict(writing=[selected[k] for k in WRITING],
                     instructions=[selected[k] for k in REQUESTS],
                     languages=languages, math=math))
