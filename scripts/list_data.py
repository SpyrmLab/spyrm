"""Public Dolly instructions for extraction and list formatting. SPDX-License-Identifier: MIT

Zero-based record numbers refer to the exact bytes pinned in world_data.
Dolly examples and their edited versions remain CC BY-SA 3.0. No dataset
text is embedded in this module. See docs/field-benchmark.md for credits.
"""
import json
from world_data import normal, keyed

SYSTEM=('Follow the request. If given a passage, use only its facts. Return only the requested '
        'list, one item per line unless another format is requested. No headings or commentary.')

POOL=(
    149,207,441,654,755,932,1178,1241,1297,1397,1534,1537,
    1611,1703,1928,2020,2354,2592,2697,2719,2886,2974,3027,3286,
    3406,3766,3786,3905,3960,4124,4185,4443,4636,4686,4714,4951,
    4991,5176,5412,5570,5602,5623,5626,5684,5838,5913,5927,5958,
    6168,6173,6397,6436,6452,6462,6504,6573,6614,6626,6680,6787,
    6798,6845,6953,6959,6970,7012,7085,7223,7251,7292,7598,7713,
    7942,7979,7997,8135,8406,8423,8466,8509,8625,8745,8773,8870,
    9298,9310,9353,9390,9432,9512,9691,9890,9940,9972,10041,10202,
    10301,10333,10346,10457,10468,10571,10606,10677,10720,10753,10828,10998,
    11077,11090,11111,11301,11322,11436,11540,11596,11837,12003,12104,12231,
    12276,12399,12407,12459,12584,12755,13071,13110,13297,13325,13348,13389,
    13494,13504,13558,13784,14163,14242,14315,14451,14497,14669,14906,14969,
)
# Retain the human-authored list items, dropping non-list greetings and titles.
HEADINGS={1537,5602,5838,5958,6680,6787,6959,7085,8625,10457,10606,12459,13389,13558,14315,
          2697,9432,932,1241,3905,5626,8406,13494,3027,4714,7012,7713,9940,12231}
# Each review/test block is half source extraction, half open-ended requests.
# These rules were chosen by inspecting references before any model output.
CASES={
    'csv':(563,1825,3865,3979,4663,5974,8216,8376,9237,12213,12278,12862,13050,14509,8861,7450),
    'source':(1502,4319,6048,7132,12896,14595,14768,12833),
    'bullets':(1517,2514,4517,9092,12844,13172,14572),
    'meters':(93,), 'capitals':(4874,), 'years':(7455,), 'dashes':(1634,),
    'count':(2611,2638,4814,8353,14569,98,1340,5485,7397,8936,12141,2919,2404)
}


def lists(path):
    rows=[json.loads(line) for line in path.read_text(encoding='utf8').splitlines()]
    reserved=set()
    def pair(i,mode=None):
        r=rows[i]
        task=r['instruction'].strip()
        text=r['context'].strip()
        answer=r['response'].strip()
        for item in (text,task):
            if item and normal(item) in reserved:
                raise ValueError('Repeated Dolly passage or instruction.')
            if item:
                reserved.add(normal(item))
        lines=[line.strip() for line in answer.splitlines() if line.strip()]
        if i in HEADINGS:
            lines=lines[1:]
        if i in (1241,10457):
            lines=lines[:-1]
        if not lines or (mode in ('source','csv') and not text):
            raise ValueError('Incomplete list example.')
        sample=dict(key='dolly-list-'+str(i),question=task+('\n\n'+text if text else ''),answer='\n'.join(lines))
        if mode:
            sample['mode']=mode
        return sample

    pool=[pair(i) for i in sorted(POOL,key=lambda i:keyed('dolly-list',i))]
    extraction=[pair(i,m) for m in ('csv','source') for i in CASES[m]]
    other=[pair(i,m) for m,ids in CASES.items() if m not in ('csv','source') for i in ids]
    # Interleave two independent sets, allocating one in three pairs to review.
    review,test=[],[]
    for j,(a,b) in enumerate(zip(extraction,other,strict=True)):
        (review if j%3==0 else test).extend([a,b])
    if (len(pool),len(review),len(test))!=(144,16,32):
        raise ValueError('Unexpected split sizes.')
    parts=dict(train=pool[:128],validation=pool[128:],review=review)
    package=dict(format=1,system={'lists':SYSTEM},lessons={'lists':parts})
    def content():
        return (json.dumps(package,ensure_ascii=False,sort_keys=True,separators=(',',':'))+'\n').encode('utf8')
    practice=content()
    parts['test']=test
    return practice,content()
