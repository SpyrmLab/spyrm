"""Replay checks independent of model availability. SPDX-License-Identifier: MIT"""
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from release_language import counts, gap, grade, config_id, replay_metadata

class LanguageReplay(unittest.TestCase):
    def test_primary_measure_matches_the_study(self):
        sample = {'id':'ex', 'lang':'es', 'hash':'1'*64, 'matched':True,
                  'both':False, 'loop':False, 'unknown':False, 'copy':False,
                  'prompt':'never shared', 'answer':'never shared'}
        self.assertTrue(grade('languages', sample, 9)['passed'])
        result = grade('writing', sample, 896)
        self.assertFalse(result['passed'])
        self.assertEqual(set(result), {'id','lang','hash','matched','passed','loop','unknown','generated'})
        with self.assertRaises(ValueError): grade('writing', sample, 897)
        with self.assertRaises(ValueError): grade('languages', sample, 257)

    def test_decoder_attestation(self):
        output=b'[4 tokens, 10.5 tok/s, first after 0.1 s]\n[12 tokens, 8.5 tok/s, first after 0.2 s]\n'
        self.assertEqual(counts(output,12,2),[4,12])
        for limit,n in [(11,2),(12,1),(12,3)]:
            with self.assertRaises(ValueError): counts(output,limit,n)

    def test_matching_never_separates_the_two_training_seeds(self):
        def arm(seed,answers):
            return {'seed':seed,'cases':[{'id':key,'passed':ok} for key,ok in enumerate(answers)]}
        before=[arm(42,[True,False]),arm(91,[False,True])]
        after=[arm(42,[False,True]),arm(91,[True,False])]
        self.assertEqual(gap(before,after),dict(clusters=2,n=4,wins=2,losses=2,delta=0,low=0,high=0))
        with self.assertRaises(ValueError): gap(before,after[::-1])
        after[1]['cases'].reverse()
        with self.assertRaises(ValueError): gap(before,after)

    def test_same_study_different_producer_invalidates_answer_cache(self):
        p={'study':'languages','task':'aya-dialogue','binary':'a'*64,'questions':'b'*64,'limit':256,'code':{}}
        q=dict(p,binary='c'*64)
        self.assertEqual(config_id(p),config_id(q))
        self.assertNotEqual(config_id(p),config_id(dict(p,limit=512)))
        ck='1'*64
        key=replay_metadata(p,42,'1',ck)
        for params in ((q,42,'1',ck),(p,42,'1.1',ck),(p,42,'1','2'*64),(p,91,'1',ck)):
            self.assertNotEqual(key,replay_metadata(*params))

if __name__=='__main__':
    unittest.main()
