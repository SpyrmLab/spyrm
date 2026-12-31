"""Verify the three-way CPU records offline without MLX or external CLIs.
SPDX-License-Identifier: MIT
"""
from collections import Counter
from copy import deepcopy
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import three_way as study


class ThreeWay(unittest.TestCase):
    def test_control_pairs_and_prompt_uniqueness(self):
        rows, prompts = study.inputs()
        self.assertEqual(len(set(prompts)), 96)
        self.assertEqual(Counter(row[0] for row in rows), {
            'travel': 24, 'tickets': 24, 'arithmetic-id': 12, 'arithmetic-en': 12,
            'evidence': 12, 'missing': 12})
        for en, indonesian in zip(rows[48:72:2], rows[49:72:2], strict=True):
            self.assertEqual(en[-1], indonesian[-1])
            self.assertEqual((en[0], indonesian[0]), ('arithmetic-en', 'arithmetic-id'))
        for fact, control in zip(rows[72::2], rows[73::2], strict=True):
            self.assertEqual(fact[1], control[1])
            self.assertEqual(fact[2].split('. ')[1], control[2].split('. ')[1])
            self.assertIn(fact[-1], fact[2])
            self.assertEqual(control[-1], 'UNKNOWN')
            self.assertIn('Kaca = ', control[2])

    def test_strict_answers(self):
        answers = [row[-1] for row in study.questions()]
        predictions = {key: answers[:] for key in study.VERSIONS}
        predictions['spyrm'][0] += '\n'
        predictions['pythia'][0] += '.'
        predictions['langrad'][-1] = ''
        score = study.inference_score(predictions)
        self.assertEqual(score['sameAfterTrim'], 94)
        self.assertEqual(score['exact']['travel']['spyrm'], 24)
        self.assertEqual(score['exact']['travel']['pythia'], 23)
        self.assertEqual(score['exact']['missing']['langrad'], 11)
        predictions['pythia'].pop()
        with self.assertRaises(ValueError):
            study.inference_score(predictions)

    def test_complete_archive(self):
        archive = json.loads((ROOT/'docs/three-way.json').read_text())
        summary = study.verify(archive)
        self.assertEqual(len(archive['trained']), 3)
        for task in summary['trained']:
            self.assertEqual(len(archive['trained'][task]['runs']), 9)
        self.assertEqual(set(study.intervals(archive, 400)), {'pythia', 'langrad'})
        for change in (
            lambda doc: doc['engines'].update(pythia='1.3.1'),
            lambda doc: doc['trained']['tickets']['runs'].pop(),
            lambda doc: doc['trained']['travel']['runs'][0].update(seed=91),
            lambda doc: doc['trained']['notice']['runs'][0]['scores'].update(exact=-1),
            lambda doc: doc['trained']['notice']['runs'][0]['outputs'].pop(),
            lambda doc: doc['trained']['tickets'].update(datasetSha256='different'),
            lambda doc: doc['inference']['predictions'].pop('langrad'),
            lambda doc: doc['inference'].update(inputDigest='different'),
            lambda doc: doc['inference']['exact']['missing'].update(langrad=13),
        ):
            doc = deepcopy(archive)
            change(doc)
            with self.assertRaises(ValueError):
                study.verify(doc)


if __name__ == '__main__':
    unittest.main()
