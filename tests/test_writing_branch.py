"""No checkpoint or model downloads are needed to check the replay boundary."""
import hashlib
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unicodedata
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
from crew_exam import prompt
from writing_branch import history


class Replay(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.meta = dict(name='Mist', cycle=148)
        self.rows = [dict(question=f'Example {i}') for i in range(108)]
        self.course = dict(train=self.rows[:72], validation=self.rows[72:84], test=self.rows[84:])
        self.exam = dict(writing=[dict(question='Original exam')])

    def run_with(self, used, count=4, visit=9):
        def digest(index):
            text = prompt('writing', self.rows[index] if index >= 0 else self.exam['writing'][0])
            norm = ' '.join(unicodedata.normalize('NFKC',text).lower().split())
            return hashlib.sha256(('key '+norm).encode()).hexdigest()
        auto = dict(track='member', task='Mist', cycle=148, visit=visit)
        if count is not None:
            auto['notebookCount'] = count
        saved = dict(id='unused', auto=auto, seenKey='key', seen=['older']+[digest(i) for i in used])
        (self.folder/'status.json').write_text(json.dumps(saved))
        return history(self.folder/'adapter', self.meta, self.course, self.exam)

    def test_only_the_expected_four_training_prompts_can_be_practiced_again(self):
        self.assertEqual(self.run_with(range(56,60)), dict(visit=9, repeated=[56,57,58,59]))
        self.assertEqual(self.run_with([], None, 6), dict(visit=6, repeated=[]))
        self.assertEqual(self.run_with(range(12,16), 4, 10)['repeated'],[12,13,14,15])

    def test_any_other_overlap_and_missing_history_are_rejected(self):
        for indices in ([56,57,58], [55,56,57,58], [], [56,57,58,59,60],
                        [56,57,58,59,72], [56,57,58,59,84], [56,57,58,59,-1]):
            with self.subTest(indices=indices), self.assertRaises(ValueError):
                self.run_with(indices)
        for count, visit in ((0,9),(None,9),(4,6),(3,9)):
            with self.assertRaises(ValueError):
                self.run_with(range(56,60),count,visit)

    def test_a_held_out_alias_of_a_replayed_prompt_is_rejected(self):
        self.rows[90]['question'] = 'EXAMPLE   ５６'
        with self.assertRaisesRegex(ValueError,'exam'):
            self.run_with(range(56,60))


if __name__ == '__main__':
    unittest.main()
