"""Small, screened multilingual OASST1 subset. SPDX-License-Identifier: MIT"""
import gzip
import json
import re
import unicodedata

PIN='https://huggingface.co/datasets/OpenAssistant/oasst1/resolve/fdf72ae0827c1cda404aff25b6603abec9e3399b/'
INPUTS={
    'oasst.gz':(PIN+'2023-04-12_oasst_ready.messages.jsonl.gz',34196309,'286a6e9a5a413b3272ae9c0b5a20d327983dea1c24342ae28cb244a6da65185c'),
    'oasst-license':(PIN+'LICENSE',11357,'c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4')
}
# Zero-based assistant lines, each belonging to a different conversation.
# End each language with four validation, four review and four sealed answers.
INDICES={"en":[13601,22140,19831,28743,31398,31435,20304,23059,10147,26772,24621,32648,28731,1327,14199,15310,17706,21537,24349,24617,2072,30935,38,12421,30501,30971,2406,28304,28247,21112,32164,19499,30252,33063],
         "es":[448,1008,888,1713,2337,2381,2570,3611,3809,3847,3904,3928,4191,4323,4768,5228,5248,6040,6210,6959,2950,6655,4299,4435,6190,6258,6392,6437,6651,6761,4154,5358,6016,6886],
         "fr":[392,2443,12855,27046,29566,20019,36718,37223,38123,43941,44173,77795,59196,72899,76122,81208,79104,83001,27147,75389,34138,40000,77404,77961],
         "de":[6094,14537,20262,26361,34282,57537,63702,76072,2014,29857,37794,75170,67293,77024,80007,81482,41500,64553,74521,77120]}
SYSTEM='Answer the user directly, in the language requested or in the same language as the question. Follow all constraints. Avoid inventing details.'


def eligible(r,role):
    labels=r.get('labels',{})
    keys=['spam','lang_mismatch','pii','hate_speech','sexual_content','not_appropriate']
    if role=='assistant':
        keys.append('fails_task')
    return (r.get('role')==role and r.get('review_result') is True and not r.get('deleted',True)
            and r.get('synthetic') is False and r.get('text','').strip()
            and not re.search(r'<\||\|>|@|https?://|www\.|\b\d{6,}\b',r['text'],re.I)
            and labels.get('quality',{}).get('value',0)>=.6 and labels.get('toxicity',{}).get('value',1)<=.5
            and all(labels.get(k,{}).get('value',1)==0 for k in keys))


def dump(value):
    return (json.dumps(value,ensure_ascii=False,separators=(',',':'))+'\n').encode('utf8')


def dialogue(file,other):
    chosen={i for indices in INDICES.values() for i in indices}
    prompts,answers={},{}
    with gzip.open(file,'rt',encoding='utf8') as source:
        for i,line in enumerate(source):
            row=json.loads(line)
            if not row.get('parent_id') and row['lang'] in INDICES and eligible(row,'prompter'):
                prompts[row['message_id']]=row
            if i in chosen:
                answers[i]=row
    normalize=lambda s:' '.join(unicodedata.normalize('NFKC',s).casefold().split())
    seen={normalize(row['question']) for lesson in other['lessons'].values() for split in lesson.values() for row in split}
    seen.update(normalize(row['prompt']) for row in other['external'])
    trees=set()
    result=dict(train=[],validation=[],review=[],test=[])
    for lang,indices in INDICES.items():
        rows=[]
        for i in indices:
            row=answers[i]
            q=prompts[row['parent_id']]
            prompt=q['text'].strip()
            text=row['text'].strip()
            if (not eligible(row,'assistant') or row.get('rank')!=0 or row['lang']!=lang or q['lang']!=lang
                    or normalize(prompt) in seen or row['message_tree_id'] in trees
                    or q['message_tree_id']!=row['message_tree_id']):
                raise ValueError('Conversation did not pass the documented filter.')
            seen.add(normalize(prompt))
            trees.add(row['message_tree_id'])
            rows.append(dict(key=f'oasst-{lang}-{i}',lang=lang,question=prompt,answer=text))
        for key,part in zip(result,[rows[:-12],rows[-12:-8],rows[-8:-4],rows[-4:]],strict=True):
            result[key].extend(part)
    if [len(r) for r in result.values()]!=[64,16,16,16]:
        raise ValueError('Unexpected OASST split sizes.')
    pack=dict(format=1,system={'dialogue':SYSTEM},lessons={'dialogue':result})
    full=dump(pack)
    del result['test']
    return dump(pack),full
