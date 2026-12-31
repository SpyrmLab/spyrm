"""The cap diagnostic uses actual native counts and the same answers as the first study."""
from pathlib import Path
import sys
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
import release_lengths as lengths

class VersionLengths(unittest.TestCase):
    def test_no_estimated_token_counts(self):
        values=['a','b']
        reply=dict(kind='done',predictions=values,trimmed=False,tokens=[9,256])
        self.assertEqual(lengths.replayed(reply,values),[9,256])
        for change in [dict(kind='partial'),dict(predictions=['a','b ']),dict(trimmed=True),
                       dict(tokens=[257,22]),dict(tokens=[]),dict(tokens=[True,1])]:
            with self.assertRaises(ValueError):
                lengths.replayed({**reply,**change},values)

    def test_read_complete_terminal_counts(self):
        text='\n[256 tokens, 32.0 tok/s]\n\n[211 tokens, 31.6 tok/s]\n'
        self.assertEqual(lengths.logged(text,2),[256,211])
        for damaged in [text+text,text[:20],text.replace('211','257')]:
            with self.assertRaises(ValueError):lengths.logged(damaged,2)

    def test_bound_to_version_and_case_order(self):
        old=lengths.reference()['runs']
        self.assertEqual(len(old),30)
        for key,batch in old.items():
            if key[0] not in lengths.WRITING:continue
            sizes=[256]*len(batch['cases'])
            entry=lengths.bound(batch,sizes)
            self.assertEqual([row['hash'] for row in entry['cases']],[c['hash'] for c in batch['cases']])
            self.assertEqual(entry['checkpoint'],batch['checkpoint'])
            self.assertTrue(all(x['capped'] for x in entry['cases']))
            with self.assertRaises(ValueError):lengths.bound(batch,sizes[:-1])
