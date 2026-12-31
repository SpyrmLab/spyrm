"""Recount recorded predictions and enforce the boundary between trials."""
# SPDX-License-Identifier: MIT
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import transfer


class CpuFollowup(unittest.TestCase):
    def test_answers(self):
        data = json.loads((ROOT / 'docs/cpu-followup.json').read_text(encoding='utf-8'))
        prior = transfer.read(transfer.REPORT)
        self.assertEqual(data['seeds'], prior['seeds'])
        self.assertEqual(data['base'], prior['smollmCpuSha256'])
        self.assertEqual(data['langradCommit'], prior['langradCommit'])
        rows = data['prompts']
        self.assertEqual(len(rows), 192)
        self.assertEqual(len({row['prompt'].casefold().strip() for row in rows}), len(rows))
        for task in ('tickets', 'travel', 'notice'):
            train, valid, tests = transfer.fixture(task)
            earlier = [r for r in rows if r['task'] == task and r['split'] == 'prior']
            extra = [r for r in rows if r['task'] == task and r['split'] == 'additional']
            self.assertEqual(len(extra), 0 if task == 'notice' else 24)
            self.assertFalse({r['prompt'] for r in train + valid + tests} & {r['prompt'] for r in extra})
            self.assertEqual([(r['prompt'], r['completion']) for r in tests],
                             [(r['prompt'], r['completion']) for r in earlier])
            for run in prior['runs']:
                if run['task'] == task and run['engine'] in ('structured', 'langrad'):
                    i = data['seeds'].index(run['seed'])
                    self.assertEqual(run['outputs'], [r[run['engine']][i] for r in earlier])
        for split, totals in [('prior', [400, 400, 409]), ('additional', [125, 125, 122])]:
            items = [r for r in rows if r['split'] == split]
            for engine, total in zip(('structured', 'constant', 'langrad'), totals):
                self.assertTrue(all(len(r[engine]) == 3 for r in items))
                self.assertEqual(sum(p.strip() == r['completion'].strip()
                                     for r in items for p in r[engine]), total)
