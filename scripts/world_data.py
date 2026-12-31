"""Build versioned, local-only lessons and disjoint tests. SPDX-License-Identifier: MIT"""
import csv
import hashlib
import json
import re
from pathlib import Path

RAW = {
    'dolly': ('https://huggingface.co/datasets/databricks/databricks-dolly-15k/resolve/bdd27f4d94b9c1f951818a7da7fd7aeea5dbff1a/databricks-dolly-15k.jsonl', 13085339, '2df9083338b4abd6bceb5635764dab5d833b393b55759dffb0959b6fcbf794ec'),
    'gsmtrain': ('https://raw.githubusercontent.com/openai/grade-school-math/3101c7d5072418e28b9008a6636bde82a006892c/grade_school_math/data/train.jsonl', 4166206, '17f347dc51477c50d4efb83959dbb7c56297aba886e5544ee2aaed3024813465'),
    'gsmtest': ('https://raw.githubusercontent.com/openai/grade-school-math/3101c7d5072418e28b9008a6636bde82a006892c/grade_school_math/data/test.jsonl', 749738, '3730d312f6e3440559ace48831e51066acaca737f6eabec99bccb9e4b3c39d14'),
    'ifeval': ('https://raw.githubusercontent.com/google-research/google-research/26d8ccdab6fec61b5c83ad6327ea8bda9e580288/instruction_following_eval/data/input_data.jsonl', 207111, '67ffeee0fcb87c317c5b08a2de85557b4a7e96ada6178aa645b4954fe4b53d49'),
    'art.csv': ('https://media.githubusercontent.com/media/MuseumofModernArt/collection/6aa8da0a95e87ca67ed248577bf102a5c33afb40/Artworks.csv', 73542143, 'b9ac5a7b600fe6735d954bc6c52dd00b8be445831412f9ab45ef5c3c11cfabb2'),
    'momacopy': ('https://raw.githubusercontent.com/MuseumofModernArt/collection/6aa8da0a95e87ca67ed248577bf102a5c33afb40/LICENSE.md',7048,'a2010f343487d3f7618affe54f789f5487602331c0a8d03f49e9a7c547cf0499'),
    'gsmlicense': ('https://raw.githubusercontent.com/openai/grade-school-math/3101c7d5072418e28b9008a6636bde82a006892c/LICENSE',1062,'86bbb73e855821d7c401912fd4bf82e34313e6e3b6fd6f909f2b6cc9e209a53b')
}

# Zero-based rows from the pinned file. Only context-free creative writing.
WRITING = [int(i) for i in """6801 1848 2630 11472 9551 5851 6898 112 7734 12041 12336 13603 14150 9810 2945 11327 7722 9109 12874 5030
13917 6484 2380 12087 5824 587 5803 11616 8476 4646 10644 7226 11642 2387 8563 12799 5130 14162 3941 8540
3897 3243 13393 3158 12875 788 6314 7355 7137 5712 2869 7963 7380 5926 10295 5657 3669 14179 3253 994
7050 12201 4303 7573 10389 9951 9804 9225 7920 2606 3571 8987 3197 3764 6691 4444 4988 269 2142 9465
4431 11162 8957 1318 4619 12728 1025 5529 11905 12991 1143 4477 13291 8072 13059 423 13293 11911 4083 12620
2850 5292 2612 14511 4825 2803 6581 3731 5393 12325 7410 12290 4073 670 2110 8463
783 13617 1352 11357 1762 13051 4148 14233 6704 13824 14116 1193 9385 885 13600 13359 7906 10451 8783 11470 11746 9657 886 2682""".split()]
INSTRUCTION = [1237,1242,1305,1325,1348,1389,142,1512,1601,1658,1779,1825,1843,1897,1928,1936,1964,2230,2372,2395,2605,334,3376,3409]
SYSTEM = {
    'writing': 'You are a helpful writing assistant. Follow the brief and return the finished piece directly.',
    'brief': 'Follow all requested output rules. Copy facts exactly from the museum record. Do not add commentary.',
    'math': 'Solve the word problem concisely. Show the calculations. End with #### and the numerical answer.'
}


def chat(task, question):
    return ('<|im_start|>system\n' + SYSTEM[task] + '<|im_end|>\n<|im_start|>user\n' +
            question.strip() + '<|im_end|>\n<|im_start|>assistant\n')


def keyed(kind, key):
    return hashlib.sha256(('spyrm-lab-23/' + kind + '/' + str(key)).encode()).hexdigest()


def read_lines(path):
    with path.open(encoding='utf8') as f:
        for line in f:
            yield json.loads(line)


def writing(root):
    chosen = {i:r for i,r in enumerate(read_lines(root/'dolly')) if i in WRITING}
    for i in WRITING:
        row = chosen[i]
        if row['category'] != 'creative_writing' or row['context']:
            raise ValueError('Unexpected writing source.')
        yield dict(key='dolly-'+str(i), question=row['instruction'].strip(), answer=row['response'].strip())


def mathematics(file,limit,excluded):
    raw = list(enumerate(read_lines(file)))
    count = 0
    for i,r in sorted(raw,key=lambda x:keyed(file.name,x[0])):
        question = r['question'].strip()
        answer = re.sub(r'<<[^>]*>>','',r['answer']).strip()
        norm = normal(question)
        if (norm in excluded or len(question)>1200 or len(answer)>1200 or
                not re.search(r'\n#### -?\d[\d,]*$',answer) or
                re.search(r'\b(weapon|drugs?|sex|gun|die|dead|kill|rifle|disease|medication|bullets?|poison|virus|suicide|cocaine|attack|bombs?|blood)\w*\b|<\||https?://',question+' '+answer,re.I)):
            continue
        excluded.add(norm)
        yield dict(key=file.name+'-'+str(i), question=question, answer=answer)
        count += 1
        if count==limit:
            return


def museum(root, count):
    fields=['Title','Artist','Date','Medium','Classification']
    def clean(r):
        return (r['Cataloged']=='Y' and re.fullmatch(r'(18|19|20)[0-9]{2}',r['Date']) and
                all(1<len(r[f])<=46 and not any(c in r[f] for c in '\n\r\t|<>{}"') for f in fields) and
                not re.search(r'\b(unknown|unidentified|untitled|nude|naked|sex|portrait of|violence|dead|death|war|gun|bomb|porn)\w*\b',
                              r['Artist']+' '+r['Title'],re.I))
    with (root/'art.csv').open(encoding='utf-8-sig',newline='') as f:
        candidates=[(keyed('museum',r['ObjectID']), r['ObjectID'],[r[k] for k in fields])
                    for r in csv.DictReader(f) if clean(r)]
    artists,titles=set(),set()
    for _,key,values in sorted(candidates):
        title,artist,date,medium,kind=values
        if normal(title) in titles or normal(artist) in artists:
            continue
        artists.add(normal(artist))
        titles.add(normal(title))
        record='\n'.join(f'{k}: {v}' for k,v in zip(fields,values))
        options=[
            ('Output one JSON object. Use keys "work" and "by" in that order for Title and Artist. Omit all other fields.',
             json.dumps({'work':title, 'by':artist},ensure_ascii=False)),
            ('Output one JSON object. Use keys "year" and "work" in that order for Date and Title. The year must be a number. Omit the artist.',
             json.dumps({'year':int(date),'work':title},ensure_ascii=False)),
            ('Write a two-line label. First line: Title. Second line: Artist, a space and Date in parentheses. Do not include a heading or medium.',
             f'{title}\n{artist} ({date})'),
            ('Return one catalog line with Date, Title and Medium in that order. Separate fields with a space, a vertical bar and a space. No labels or artist.',
             f'{date} | {title} | {medium}'),
        ]
        i=len(artists)-1
        for idx in [i%2, 2+(i//2)%2]:
            instruction,answer=options[idx]
            yield dict(key='moma-'+key+'-'+str(idx), question=record+'\n\n'+instruction, answer=answer)
        if len(artists)==count:
            return


def normal(s):
    return ' '.join(re.findall(r'\w+',s.casefold()))


def split(rows, sizes):
    result={}
    offset=0
    for name,n in zip(['train','validation','review','test'],sizes):
        result[name]=rows[offset:offset+n]
        offset+=n
    if offset!=len(rows) or len(set(normal(r['question']) for r in rows))!=offset:
        raise ValueError('Duplicate question or incomplete data.')
    return result


def create(root):
    for f,(_,size,sha) in RAW.items():
        p=root/f
        if p.is_symlink() or not p.is_file() or p.stat().st_size!=size:
            raise ValueError('Unexpected file '+f)
        with p.open('rb') as h:
            if hashlib.file_digest(h,'sha256').hexdigest()!=sha:
                raise ValueError('Unexpected hash '+f)
    seen=set()
    math=list(mathematics(root/'gsmtrain',216,seen))+list(mathematics(root/'gsmtest',64,seen))
    ifeval=[r for r in read_lines(root/'ifeval') if r['key'] in INSTRUCTION]
    if len(ifeval)!=len(INSTRUCTION):
        raise ValueError('Unexpected instruction split.')
    lessons={'writing':split(list(writing(root)),[80,20,16,24]),
             'brief':split(list(museum(root,116)),[128,32,24,48]),
             'math':split(math,[160,40,16,64])}
    for key,groups in lessons.items():
        for group,rows in groups.items():
            for row in rows:
                if '<|' in (row['question']+row['answer']) or not row['answer'].strip():
                    raise ValueError('Unexpected control character or empty answer.')
    return {'format':1,'system':SYSTEM,'lessons':lessons,'external':ifeval}


def payload(root):
    return (json.dumps(create(root),ensure_ascii=False,separators=(',',':'))+'\n').encode('utf8')


def practice(data):
    """Remove the external suite and all test rows from the service input."""
    pack=json.loads(data)
    return (json.dumps(dict(format=pack['format'],system=pack['system'],
                            lessons={task:{name:groups[name] for name in ['train','validation','review']}
                                     for task,groups in pack['lessons'].items()}),
                       ensure_ascii=False,separators=(',',':'))+'\n').encode('utf8')
