"""HotpotQA short two-article reading subset. SPDX-License-Identifier: MIT

Reconstituted data remains separately licensed under CC BY-SA 4.0.
Each question gets both annotated supporting articles in context order.
We omit distractors and never show the index of a supporting sentence.
"""
import json
from dialogue_data import dump
from member_data import unique, seed

ROOT='https://huggingface.co/datasets/hotpotqa/hotpot_qa/resolve/1908d6afbbead072334abe2965f91bd2709910ab/distractor/'
HOT={
  'hotpot-train.parquet':(ROOT+'train-00000-of-00002.parquet',165624177,'76d3bb3048a7cc73c1958107c0c5872a00d7e7d00c105b81e92f6769e7822e68'),
  'hotpot-validation.parquet':(ROOT+'validation-00000-of-00001.parquet',27452575,'c20b638ca82b21d04fe12e14ff417ad05153d4d215a65de54497fca4e972f7c6')
}
INDICES={
    'train':[9910,9730,3007,1977,1375,10463,7230,848,6905,8884,4125,4821,192,9267,2236,8557,5206,7675,2500,10457,6199,4197,2565,6088,7254,7594,9283,8356,1292,9700,10018,9162,9339,1905,3767,3962,81,9540,9168,3717,2666,10194,1258,6214,9558,4881,1293,2395,1474,6826,2302,8542,8435,1752,8692,2874,4608,5450,9148,8379,6472,7480,6092,6010,304,3112,9450,1507,5894,3379,1910,9206,9951,207,784,4516,8032,7628,5633,8493,554,1832,7946,1177,5944,7721,1916,7163,8597,7794,8300,2368,7766,8873,10055,4782,5380,2045,321,7667,9252,5969,2766,4511,9016,5049,8579,9581,3512,7251,4586,7637,3370,9612,4766,5344,2798,3207,4740,1740,2970,1202,7874,1936,5496,0,9980,8843,6463,1364,2589,4229,3326,5791,6593,5026,6733,3702,7944,7682,224,6589,8782,10384,5144,7187,8823,5487],
    'validation':[1366,4064,4,5635,5253,1579,5895,4521,4353,6461,1838,810,3483,5827,7134,3404,5471,1274,544,3684,4510,3678,7265,5160,1128,4576,5891,3368,3108,3960,2929,6790,2461,3196,7131,3293,2075,5054,1371,2967,6962,5080,1638,6639,6469,6807,2231,7002,290,2850,3767,3016,3451,1750,1855,4450,1364,1443,4227,4661,4367,7264,826,2290]
}
INSTRUCTION='Answer the question with only the shortest exact quote from the passage. Do not add any words.'


def bridges(raw,existing):
    import pyarrow.parquet as pq
    seen=set()
    for payload in existing:
        seed(json.loads(payload),seen)
    rows={}
    for part,indices in INDICES.items():
        rows[part]=[]
        wanted=set(indices)
        records={}
        offset=0
        # Avoid expanding the complete set of passages into Python objects.
        source=pq.ParquetFile(raw/f'hotpot-{part}.parquet')
        for batch in source.iter_batches(batch_size=256,use_threads=False):
            subset=[i for i in sorted(wanted) if offset<=i<offset+len(batch)]
            if subset:
                for i,doc in zip(subset,batch.take([i-offset for i in subset]).to_pylist(),strict=True):
                    records[i]=doc
                wanted.difference_update(subset)
            if not wanted:
                break
            offset+=len(batch)
        for ix,i in enumerate(indices):
            doc=records[i]
            titles=set(doc['supporting_facts']['title'])
            groups=[(title,''.join(sentences).strip()) for title,sentences in
                    zip(doc['context']['title'],doc['context']['sentences'],strict=True) if title in titles]
            passage='\n'.join(title+' — '+body for title,body in groups)
            question=doc['question'].strip()
            answer=doc['answer'].strip()
            key='hotpot-'+doc['id']
            mode=doc['type']
            if (mode!=('bridge','comparison')[ix%2] or len(groups)!=2 or len(titles)!=2
                    or answer not in passage or answer.lower() in ('yes','no')
                    or mode=='bridge' and answer.lower() in question.lower()
                    or mode=='comparison' and answer not in titles):
                raise ValueError('Expected a two-article answer span.')
            unique(seen,[key,question]+[s for pair in groups for s in pair])
            rows[part].append(dict(key=key,lang='en',kind=mode,mode='span',
                                   question=INSTRUCTION+'\n\n'+passage+'\n\n'+question,answer=answer))
    train=rows['train']
    if len(train)!=148 or len(rows['validation'])!=64:
        raise ValueError('Unexpected number of questions.')
    return (dump(dict(format=1,train=train[:128],validation=train[128:136],review=train[136:])),
            dump(dict(format=1,test=rows['validation'])))
