"""Integrity checks for the fixed English transfer set. No model or network needed."""
# SPDX-License-Identifier: MIT
from collections import Counter
import hashlib
import json
from pathlib import Path
import re
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from benchmark import splits

FIXTURE = ROOT / 'datasets/transfer-030.json'
DIGEST = 'd8ba0b5f358052892dfc969c245da90986e04ee42e79f0ca3e2e0ffc45565d87'


def norm(text):
    return re.sub('[^a-z0-9]', '', text.lower())


def original(task):
    return [row for part in splits(task) for row in part]


class TransferSet(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = json.loads(FIXTURE.read_bytes())

    def test_frozen_prompts_and_format(self):
        self.assertEqual(hashlib.sha256(FIXTURE.read_text(encoding='utf-8').encode()).hexdigest(), DIGEST)
        self.assertEqual(set(self.data), {'tickets', 'travel', 'notice'})
        for task, rows in self.data.items():
            with self.subTest(task=task):
                self.assertEqual(len(rows), 24)
                prior = original(task)
                self.assertEqual(len(prior), 84)
                for row in rows:
                    self.assertEqual(set(row), {'prompt', 'completion'})
                    self.assertTrue(row['prompt'].isascii())
                    self.assertRegex(row['completion'], r'^ \S')
                for key in ('prompt', 'completion'):
                    if task == 'travel' and key == 'completion':
                        continue  # Eight shared class labels.
                    values = {norm(row[key]) for row in rows}
                    self.assertEqual(len(values), 24)
                    self.assertTrue(values.isdisjoint(norm(row[key]) for row in prior))

    def test_new_ticket_phrases_and_balanced_names(self):
        seen = {norm(row['prompt'].splitlines()[1]) for row in original('tickets')}
        names = Counter()
        labels = Counter()
        for row in self.data['tickets']:
            name, ticket = re.fullmatch(r'Name: (\w+)\n(Ticket: .+)\nDesk \| Name:', row['prompt']).groups()
            label, copied = row['completion'].strip().split(' | ')
            self.assertEqual(name, copied)
            self.assertNotIn(norm(ticket), seen)
            seen.add(norm(ticket))
            names[name] += 1
            labels[label] += 1
        self.assertEqual(labels, dict.fromkeys(('billing', 'delivery', 'access', 'returns'), 6))
        self.assertEqual(sorted(names.values()), [4] * 6)

    def test_travel_sample_reproduces_from_source_test_rows(self):
        source = json.loads((ROOT / 'datasets/travel.json').read_bytes())
        used = {norm(text) for part in ('train', 'val') for text, _ in source[part]}
        for row in original('travel'):
            used.add(norm(re.fullmatch(r'Request: (.+)\nIntent:', row['prompt']).group(1)))

        def rank(text):
            return hashlib.sha256(('spyrm-transfer-030-v1\n' + text).encode()).digest()

        expected = []
        for label in sorted({label for _, label in source['train']}):
            candidates = [text for text, y in source['test'] if y == label]
            picked = 0
            for text in sorted(candidates, key=rank):
                if norm(text) in used:
                    continue
                used.add(norm(text))
                expected.append({'prompt': f'Request: {text}\nIntent:', 'completion': ' ' + label})
                picked += 1
                if picked == 3:
                    break
            self.assertEqual(picked, 3)
        self.assertCountEqual(self.data['travel'], expected)

    def test_notices_change_exactly_one_slot(self):
        def slots(row):
            return re.fullmatch(r'Departure: (\w+) pm\nCity: (\w+)\nAnnouncement:', row['prompt']).groups()

        hours, cities = map(set, zip(*(slots(row) for row in original('notice'))))
        fresh_cities = 0
        for row in self.data['notice']:
            hour, city = slots(row)
            self.assertNotEqual(hour in hours, city in cities)
            fresh_cities += city not in cities
            self.assertEqual(row['completion'], f' The train to {city} leaves at {hour} pm.')
        self.assertEqual(fresh_cities, 12)


if __name__ == '__main__':
    unittest.main()
