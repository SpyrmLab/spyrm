"""Supplement for per-agent training, rebuilt only from pinned source rows.
SPDX-License-Identifier: MIT
"""
import gzip
import json
import re
import unicodedata
from dialogue_data import dump, eligible

TYDI='https://huggingface.co/datasets/google-research-datasets/tydiqa/resolve/da78f23f9119363459acbaf46bf89426ff26c259/secondary_task/'
READING={
    'tydi-train.parquet':(TYDI+'train-00000-of-00001.parquet',26918058,'8139944554bcd89f6c4b167b93c9a63ec44a6d97b8caebe049061f78fcc0e786'),
    'tydi-validation.parquet':(TYDI+'validation-00000-of-00001.parquet',2484180,'38760fbfc8fa4d0765026d56cfbb65a39231ad8cf5afef40f9c962a26bd3f94d')
}
# Indices into the original files, zero-based. The final eight Dolly rows
# are held back. Assistant indices point to rated, non-synthetic, direct
# replies, not necessarily the highest-ranked sibling.
WRITING=[815,8689,3401,175,9908,4863,1780,12210,6616,8218,11299,2157,4689,12971,9757,1862,5615,12256,11937,11872,2619,6056,577,13044,12052,10352,13103,5814,11281,5099,4470,11313,5708,10383,10962,4046,13952,7784,14019,12957,11709,9725,13415,14237,9219,888,12801,7847,12612,14538,14991,11435,9981,11265,9311,13779]
LANGUAGES={"ja":[22418,719,83586,67414,81194,85795],"zh":[572,13930,15735,15892,29316,50104,58332,68140,69745,78349,79689,79941],"pt-BR":[1391,1576,8064,28836,30606,34131,34198,36472,36978,46073,59405,61272]}
QUESTIONS={
    "trainid":[38400,37286,35075,37796,36046,34757,34005,35483,38499,37073,38802,38138,38520,37477,34502,34680,34253,38462,38840,33887,34882,35166,34082,34906,37147,34540,37138,37800,37580,34274,35333,37905,36706,39379,39128,34608,37644,36480,35422,35790,36575,36089,34593,37256,37704,34286,35496,35082,39319,38830,35276,33956,36665,38362,34733,36079,34970,34587,35792,38216,37331,38411,34491,38953,38532,36372,35008,35208,38456,38339,35249,39211,33871,34118,36657,37763,38642,37628,34174,33717,35056,34634,38851,37350,37904,39403,35170,36753,34252,38277,33975,35097,36316,33715,38147,37297,36476,37828,33796,37336,34827,37318,35215,37311,36861,39280,35246,36004],
    "trainko":[47398,46685,47237,46927,46778,46535,47489,46054,47059,46428,46579,46483,46883,46876,46240,45932,47366,46202,46376,46814,46130,47396,46146,47067,47355,46527,46700,47431,47105,46141,46366,46865,46657,47001,46628,47070,47187,46860,46160,46487,47425,47122,47435,46404,46443,47150,47475,47106,47352,47304,47226,46765,46462,47135,47062,46283,46999,47192,46988,47476,47153,46392,46975,46610,46056,46903,46015,47217,46514,46055,46760,46111,47289,47264,46933,47056,47159,47374,46023,46395,47088,47316,46401,47325,46085,46191,47218,46769,46909,46910,46755,46064,47244,46695,46305,46300,45980,46507,46336,46254,46549,46770,46003,47275,46830,47178,46850,46135],
    "validationid":[4537,4186,4483,4214,4417,4281,4169,4072,4570,4550,4371,4627,4490,4508,4634,4258,4335,4395,4613,4090,4117,4276,4479,4208,4182,4587,4468,4261,4423,4454,4237,4372],
    "validationko":[3897,3887,4030,3879,3846,4017,4059,3810,3973,3914,3955,3811,3845,3832,3947,3979,4015,3830,3930,3915,3961,3829,4035,4000,3975,3924,4063,4058,3912,4054,3894,3899]
}
EXTRACT={
    'id':'Jawab pertanyaan ini hanya dengan menyalin potongan teks yang tepat dari bacaan. Jangan menambah kata apa pun.',
    'ko':'다음 글에서 정답에 해당하는 부분만 그대로 복사하세요. 다른 말은 덧붙이지 마세요.'
}


def normalize(value):
    return re.sub(r'[\W_]+','',unicodedata.normalize('NFKC',value).casefold())


def unique(seen,fields):
    keys=set(map(normalize,fields))
    if '' in keys or keys&seen:
        raise ValueError('Duplicate source, article or prompt in the member lessons.')
    seen.update(keys)


def seed(value,seen):
    if isinstance(value,list):
        for item in value:
            seed(item,seen)
    elif isinstance(value,dict):
        for k,v in value.items():
            if k in ('question','answer','prompt','key') and isinstance(v,str):
                seen.add(normalize(v))
            else:
                seed(v,seen)


def essays(file,seen):
    with file.open(encoding='utf8') as source:
        data={i:json.loads(s) for i,s in enumerate(source) if i in WRITING}
    rows=[]
    for i in WRITING:
        row=data[i]
        if row['category']!='creative_writing':
            raise ValueError('Unexpected long-form example.')
        q=row['instruction'].strip()
        if row['context'].strip():
            q+='\n\n'+row['context'].strip()
        answer=row['response'].strip()
        key='dolly-'+str(i)
        unique(seen,[key,q,answer])
        rows.append(dict(key=key,lang='en',question=q,answer=answer))
    return rows


def exchanges(file,seen):
    chosen={i for group in LANGUAGES.values() for i in group}
    prompts,answers={},{}
    with gzip.open(file,'rt',encoding='utf8') as source:
        for i,line in enumerate(source):
            row=json.loads(line)
            if row['lang'] in LANGUAGES and not row.get('parent_id') and eligible(row,'prompter'):
                prompts[row['message_id']]=row
            if i in chosen:
                answers[i]=row
    rows={}
    for lang,indices in LANGUAGES.items():
        rows[lang]=[]
        for i in indices:
            row=answers[i]
            parent=prompts[row['parent_id']]
            if (row['lang']!=lang or parent['lang']!=lang or not eligible(row,'assistant')
                    or parent['message_tree_id']!=row['message_tree_id']):
                raise ValueError('Screening failed on a member conversation.')
            key=f'oasst-{lang}-{i}'
            q=parent['text'].strip()
            unique(seen,[key,q,row['message_tree_id']])
            rows[lang].append(dict(key=key,lang=lang,question=q,answer=row['text'].strip()))
    return rows


def passages(raw,seen):
    try:
        import pyarrow.parquet as pq
    except ImportError:
        raise ValueError('Use pyarrow==22.0.0 for --members preparation. Verification does not need it.') from None
    train,validation,review,test={},{},{},{}
    for split in ['train','validation']:
        table=pq.ParquetFile(raw/f'tydi-{split}.parquet').read(use_threads=False)
        for lang,prefix in [('id','indonesian-'),('ko','korean-')]:
            rows=[]
            records=table.take(QUESTIONS[split+lang]).to_pylist()
            for doc in records:
                ctx,q=doc['context'].strip(),doc['question'].strip()
                answers=doc['answers']['text']
                a=answers[0].strip()
                # Some exported offsets refer to an earlier version of a
                # passage. Keep only unambiguous, verbatim answer strings
                # with unanimous annotations. No offset enters a prompt.
                if (not doc['id'].startswith(prefix) or len(set(answers))!=1 or ctx.count(a)!=1
                        or a.lower() in q.lower()
                        or '<|' in ctx+q or '|>' in ctx+q):
                    raise ValueError('Invalid extractive example '+doc['id'])
                key='tydi-'+doc['id']
                unique(seen,[key,doc['title'],ctx,q])
                rows.append(dict(key=key,lang=lang,question=EXTRACT[lang]+'\n\n'+ctx+'\n\n'+q,answer=a,mode='span'))
            if split=='train':
                train[lang],validation[lang],review[lang]=rows[:96],rows[96:102],rows[102:]
            else:
                test[lang]=rows
    return train,validation,review,test


def members(raw,existing):
    seen=set()
    for payload in existing:
        seed(json.loads(payload),seen)
    writing=essays(raw/'dolly',seen)
    languages=exchanges(raw/'oasst.gz',seen)
    training,validation,review,reading=passages(raw,seen)
    if (len(writing)!=56 or [len(a) for a in languages.values()]!=[6,12,12]
            or any([len(g[l]) for g in [training,validation,review,reading]]!=[96,6,6,32] for l in ['id','ko'])):
        raise ValueError('Invalid member split.')
    practice=dict(format=1,writing=writing[:48],languages=languages,reading=training,
                  validation=validation,review=review)
    held=dict(format=1,writing=writing[48:],reading=reading)
    return dump(practice),dump(held)
