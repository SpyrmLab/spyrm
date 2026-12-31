"""Rotating training material and a second, disjoint evaluation set. SPDX-License-Identifier: MIT"""
import gzip
import json
import re
import unicodedata
from dialogue_data import INDICES, eligible, dump
from world_data import read_lines, normal, mathematics, museum

# Zero-based line numbers in the pinned Dolly and OASST files.
WRITING=[3784,11229,9371,14752,7850,5168,9519,12334,3004,14118,11735,5503,236,7202,11710,13919,12765,8751,5073,1447,12637,7168,4267,4765,10757,13453,11696,9959,5448,11705,8442,1466,14925,2650,7484,10712,13056,2576,1254,2362,3039,6961,605,5908,10983,11484,1649,8017,4845,2711,6085,5630,9060,3708,10193,864,1216,3574,7262,4638,14462,11997,11668,1899]
DIALOGUE={"de":[36391,20182,76650,33652,61616,76735,45723,37968],
         "fr":[66437,65826,75958,32726,86462,27071,74072,31124],
         "es":[55402,13425,50990,11936,53652,19595,6372,54079,9752,53917,11802,8706,52547,14843,12364,49620,54785,48891,50974,3900,8632,49901,14459,60076],
         "en":[76311,74133,81456,58712,85537,72806,35349,57978,54837,87086,44018,79757,81840,36357,1871,83996,81297,78898,86474,87074,77164,19933,42396,45526]}
HELD_WRITING=[4194,11991,8617,9628,9403,3668,5040,11130,13979,13785,12549,10485,12375,14255,11866,2933]
HELD_DIALOGUE={"en":[30015,28099,60889,17144],
         "es":[7562,56625,81309,58196],
         "de":[30690,43407,56277,31212],
         "fr":[27966,84475,37480,77501]}
HELD_RULES=[1203,136,1402,1508,1516,1571,163,1691,1713,1813,1880,2100,2169,3709,2497,2591,2616,2908,3035,3326,3345,3386,3415,371]


def conversations(root):
    train={i:lang for lang,ids in DIALOGUE.items() for i in ids}
    test={i:lang for lang,ids in HELD_DIALOGUE.items() for i in ids}
    original={i for ids in INDICES.values() for i in ids}
    if set(train)&set(test) or (set(train)|set(test))&original:
        raise ValueError('Duplicate answer id.')
    lines,questions={},{}
    with gzip.open(root/'oasst.gz','rt',encoding='utf8') as f:
        for i,line in enumerate(f):
            row=json.loads(line)
            if i in train or i in test or i in original:
                lines[i]=row
            if not row.get('parent_id') and row['lang'] in DIALOGUE and eligible(row,'prompter'):
                questions[row['message_id']]=row
    trees={lines[i]['message_tree_id'] for i in original}
    def examples(indices):
        for i,lang in indices.items():
            a=lines[i]
            q=questions[a['parent_id']]
            tree=q['message_tree_id']
            if (a['message_tree_id']!=tree or tree in trees or a['lang']!=lang or q['lang']!=lang
                    or a['rank']!=0 or not eligible(a,'assistant')):
                raise ValueError('Invalid conversation.')
            trees.add(tree)
            yield dict(key=f'oasst-{lang}-{i}',lang=lang,question=q['text'].strip(),answer=a['text'].strip())
    return list(examples(train)),list(examples(test))


def artwork(root):
    # Keep one familiar instruction and add one with a different order, key
    # set or output structure. All fields come directly from the collection.
    records=list(museum(root,116+192+32+16))[232:]
    source=[r for r in records if '@' not in r['question']][:448]
    for i,row in enumerate(source):
        if i%2==0:
            yield row
            continue
        record=row['question'].split('\n\n')[0]
        title,artist,date,medium,kind=[s.split(': ',1)[1] for s in record.splitlines()]
        options=[
            ('Write one JSON object with keys "artist", "year" and "type", in that order. Copy Artist and Classification as strings. Use Date as an integer. Omit Title and Medium.',
             json.dumps(dict(artist=artist,year=int(date),type=kind),ensure_ascii=False)),
            ('Output exactly two lines. Start with the Date, a space, an em dash, a space and the Title. On the second line give only the Classification. Omit the artist and medium.',
             f'{date} — {title}\n{kind}'),
            ('Return only one JSON object. Use the keys "medium" and "title" in this order for Medium and Title. Preserve punctuation. Do not mention any other field.',
             json.dumps(dict(medium=medium,title=title),ensure_ascii=False)),
            ('Write the Title, Classification and Artist on a single line, in that order. Use a space, a slash and a space between fields. No labels, year or medium.',
             f'{title} / {kind} / {artist}')
        ]
        idx=i//2%len(options)
        instruction,answer=options[idx]
        yield dict(key=row['key'].rsplit('-',1)[0]+'-'+str(idx+4),question=record+'\n\n'+instruction,answer=answer)


def library(root,original,conversations_pack):
    original_rows=[r for group in (original,conversations_pack) for task in group['lessons'].values()
                   for split in task.values() for r in split]
    def key(s):
        return normal(unicodedata.normalize('NFKC',s))
    seen={key(r['question']) for r in original_rows}
    seen.update(key(r['prompt']) for r in original['external'])
    ids={r['key'] for r in original_rows}
    def accept(r):
        prompt=r.get('prompt') or r['question']
        text=prompt+'\n'+r.get('answer','')
        if (key(prompt) in seen or r['key'] in ids or '<|' in text or '|>' in text or '\0' in text
                or not prompt.strip() or len(text)>3100 or re.search(r'https?://|www\.|[\w.+-]+@[\w.-]+',text)):
            raise ValueError('Invalid or duplicate library entry '+str(r['key']))
        ids.add(r['key'])
        seen.add(key(prompt))
        return r

    selected=set(WRITING+HELD_WRITING)
    dolly={i:r for i,r in enumerate(read_lines(root/'dolly')) if i in selected}
    def stories(numbers):
        for i in numbers:
            row=dolly[i]
            if row['category']!='creative_writing' or row['context']:
                raise ValueError('Unexpected writing row.')
            yield dict(key=f'dolly-{i}',question=row['instruction'].strip(),answer=row['response'].strip())

    more,unseen=conversations(root)
    works=list(artwork(root))
    # Questions already present in *any* canonical split are ineligible.
    excluded={normal(r['question']) for r in original_rows}
    problems=list(mathematics(root/'gsmtrain',640,excluded))
    new_math=list(mathematics(root/'gsmtest',128,excluded))
    rules=[r for r in read_lines(root/'ifeval') if r['key'] in HELD_RULES]
    train=dict(writing=list(stories(WRITING)),brief=works[:384],math=problems,dialogue=more)
    test=dict(writing=list(stories(HELD_WRITING)),brief=works[384:],math=new_math,dialogue=unseen,external=rules)
    for group,sizes in [(train,[64,384,640,64]),(test,[16,64,128,16,24])]:
        if list(map(len,group.values()))!=sizes:
            raise ValueError('Incomplete field library.')
        for rows in group.values():
            for row in rows:
                accept(row)
    return dump(dict(format=1,train=train)),dump(dict(format=1,test=test))
