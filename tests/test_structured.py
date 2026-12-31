"""Test the opt-in training order without MLX, model weights or network."""
# SPDX-License-Identifier: MIT
from contextlib import redirect_stderr
from io import StringIO
from pathlib import Path
import json
import tempfile
import random
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
from generate import ClosedLabels, training_order, parser


class TrainingOrder(unittest.TestCase):
    def setUp(self):
        self.rows = [([i], [9, i % 4, 2]) for i in range(48)]

    def test_old_order_and_initial_weights_unchanged(self):
        expected = self.rows.copy()
        random.Random(43).shuffle(expected)
        self.assertEqual(training_order(self.rows, 43), expected)
        self.assertEqual(self.rows[0][0], [0])

    def test_common_prefix_and_even_coverage(self):
        result = training_order(self.rows, 43, 'balanced')
        for i in range(0, 48, 4):
            self.assertEqual({a[1] for _, a in result[i:i+4]}, set(range(4)))
        self.assertEqual(sorted(result), self.rows)
        self.assertEqual(result, training_order(self.rows, 43, 'balanced'))
        self.assertNotEqual(result, training_order(self.rows, 44, 'balanced'))

    def test_skew_and_partial_batches_keep_every_example_once(self):
        rows = [([n], [7, 8, 9, 2]) for n in range(101)] + [([102], [7, 2]), ([105], [7, 3, 2])]
        for seed in range(5):
            self.assertEqual(sorted(training_order(rows, seed, 'balanced')), rows)

    def test_fallback_and_invalid_order(self):
        rows = self.rows[::4]
        for part in ([], rows[:1], rows):
            self.assertEqual(training_order(part, 12, 'balanced'), training_order(part, 12))
        with self.assertRaises(ValueError):
            training_order(rows, 12, 'duplicate')

    def test_cli_defaults_and_torch_boundary(self):
        args = ['train', '--train', 't', '--validation', 'v', '--base', 'b', '--out', 'o']
        self.assertEqual(parser().parse_args(args).order, 'shuffle')
        self.assertEqual(parser().parse_args(args+['--order', 'balanced']).order, 'balanced')
        with redirect_stderr(StringIO()), self.assertRaises(SystemExit):
            parser(mlx=False).parse_args(args+['--order', 'balanced'])


class Alphabet:
    eos_token_id = 0
    all_special_ids = [0, 33]

    def encode(self, value, **options):
        return list(map(ord, value))

    def decode(self, tokens, **options):
        return ''.join(map(chr, tokens))


class LabelConstraints(unittest.TestCase):
    def tree(self, labels, budget=16):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder)/'labels.json'
            path.write_text(json.dumps(labels), encoding='utf-8')
            return ClosedLabels(path, Alphabet(), budget)

    def test_legal_prefix_can_also_end(self):
        tree = self.tree([' a', ' apple', ' bee', ' ✓'])
        self.assertEqual(tree.next_tokens(()), [32])
        self.assertEqual(tree.next_tokens((32,)), [97, 98, ord('✓')])
        self.assertEqual(tree.next_tokens((32, 97)), [0, ord('p')])
        self.assertEqual(tree.next_tokens((32, 97, 0)), [0])
        with self.assertRaises(ValueError):
            tree.next_tokens((99,))

    def test_reject_malformed_aliases_special_and_unreachable_choices(self):
        for data in (['a'], ['a', ' A'], [None, 'a'], {'A': 1, 'B': 2}, ['a','  '],
                     ['x','X!'], ['a', '<|end|>'], ['a', 'x\n'], ['a', '\u200b'],
                     ['a', 'x'*81], ['A','Ａ'], list(map(str, range(33)))):
            with self.subTest(data=data), self.assertRaises(ValueError):
                self.tree(data)
        with self.assertRaises(ValueError):
            self.tree(['ok', 'too long'], 3)

    def test_only_mlx_predict_takes_label_file(self):
        argv = ['predict','--base','b','--prompts','p','--labels','labels.json']
        self.assertEqual(parser().parse_args(argv).labels, Path('labels.json'))
        with redirect_stderr(StringIO()), self.assertRaises(SystemExit):
            parser(mlx=False).parse_args(argv)


if __name__ == '__main__':
    unittest.main()
