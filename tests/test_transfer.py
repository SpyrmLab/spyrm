"""Recheck the published training outputs and all browser-visible examples."""
# SPDX-License-Identifier: MIT
from copy import deepcopy
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
import transfer as t
import label_check as labels


class Report(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = t.read(t.REPORT)

    def test_every_prediction_available_in_browser(self):
        visible = t.read(t.ROOT/'public/training-results.json')
        self.assertEqual(t.browser_data(self.data), visible)
        self.assertEqual(len(visible['cases']), 144)
        self.assertEqual(len(self.data['runs']), 54)

    def test_repeated_labels_and_external_controls(self):
        data = t.read(labels.REPORT)
        scores = labels.check(data)
        train, val, choices, groups = labels.cases()
        self.assertEqual(len(choices), 8)
        self.assertEqual(len(groups['inScope']), 192)
        self.assertEqual(len(groups['unrelated']), 32)
        seen = {r['prompt'] for r in train+val+t.fixture('travel')[2]}
        self.assertFalse(seen.intersection(r['prompt'] for r in sum(groups.values(), [])))
        for name in ('smollm', 'qwen'):
            self.assertEqual(scores[name]['restricted']['invalid'], 0)
            self.assertEqual(scores[name]['restricted']['unrelatedLabeled'], 32)
        data['smollm']['restricted'][0] = 'never a training label'
        with self.assertRaises(ValueError):
            labels.check(data)

    def test_no_extra_or_missing_fits(self):
        for change in ['drop', 'duplicate', 'swap', 'extra']:
            bad = deepcopy(self.data)
            runs = bad['runs']
            if change == 'drop':
                runs.pop()
            elif change == 'duplicate':
                runs[1] = runs[0]
            elif change == 'swap':
                runs[0], runs[3] = runs[3], runs[0]
            else:
                runs[0]['path'] = 'not a result'
            with self.assertRaises(ValueError):
                t.verify(bad)

    def test_reject_truncated_output_wrong_data_and_bad_timing(self):
        for key, value in [('outputs', ['x']*47), ('dataset', 'changed'), ('seconds', True),
                           ('outputs', ['']*47+[{}]), ('seconds', float('nan'))]:
            bad = deepcopy(self.data)
            bad['runs'][0][key] = value
            with self.assertRaises(ValueError):
                t.verify(bad)

    def test_exact_scoring_and_denominators(self):
        data = deepcopy(self.data)
        for row in data['runs']:
            truth = [case['completion'].strip() for case in t.fixture(row['task'])[2]]
            row['outputs'] = [' '+answer+'\n' for answer in truth]
        data['runs'][0]['outputs'][0] += 'extra'
        stats = t.summary(data, 40)
        for key, perfect, deficit in [('original', 216, 1), ('transfer', 216, 0), ('both', 432, 1)]:
            self.assertEqual(stats[key]['scores']['shuffle']['total'], perfect-deficit)
            self.assertEqual(stats[key]['scores']['structured']['total'], perfect)
            delta = stats[key]['difference95']['structured vs shuffle']
            self.assertEqual(delta[0], round(100*deficit/perfect, 2))
            self.assertLessEqual(delta[1], delta[2])


if __name__ == '__main__':
    unittest.main()
