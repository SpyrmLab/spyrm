"""Offline tests for the opt-in seven-projection experiment."""
# SPDX-License-Identifier: MIT
import contextlib
import io
from pathlib import Path
from types import SimpleNamespace
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'scripts'))
import all_projections as experiment
import benchmark
import generate
from torch_lora import check_config


class ProjectionTargets(unittest.TestCase):
    def test_training_cli_keeps_existing_attention_layout(self):
        command = ['train', '--base', '.', '--train', 't', '--validation', 'v', '--out', 'o']
        qv = generate.parser().parse_args(command)
        self.assertEqual(generate.projection_names(qv.targets), ['self_attn.q_proj', 'self_attn.v_proj'])
        attention = [f'self_attn.{k}_proj' for k in 'qkvo']
        self.assertEqual(generate.projection_names('attn'), attention)
        seven = generate.parser().parse_args(command + ['--targets', 'all'])
        self.assertEqual(generate.projection_names(seven.targets),
                         attention + ['mlp.gate_proj', 'mlp.down_proj', 'mlp.up_proj'])
        with self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
            generate.parser(mlx=False).parse_args(command + ['--targets', 'all'])
        config = dict(fine_tune_type='lora', num_layers=8, lora_parameters=dict(
            rank=8, scale=2., dropout=0., keys=generate.projection_names('all')))
        with self.assertRaises(ValueError):
            check_config(config, 30)

    def test_unsupported_runtimes_fail_before_writing_outputs(self):
        for engine in ('prepare', 'spyrm-torch', 'pythia'):
            with self.assertRaises(ValueError):
                benchmark.run(SimpleNamespace(engine=engine, targets='all', pythia_version='1.3.1'))

    def test_constant_rate_is_only_for_the_optional_mlx_run(self):
        for engine, targets in [('pythia', 'all'), ('spyrm', 'attn'), ('spyrm-torch', 'all')]:
            with self.assertRaises(ValueError):
                benchmark.run(SimpleNamespace(engine=engine, targets=targets, fixed_lr=True))
        self.assertEqual([generate.rate(.0006, i, 48, 0, 'constant') for i in range(48)], [.0006]*48)

    def test_shared_run_keeps_the_langrad_scores_and_main_report(self):
        data = experiment.cpu.read(ROOT/'docs/all-projections.json')
        baseline = experiment.cpu.read(ROOT/'docs/three-way.json')
        result = experiment.compare(data, baseline, draws=80)
        self.assertEqual(set(result['pairedDifference95']), {'spyrm', 'spyrm-fixed'})
        self.assertEqual(result['all']['langrad'], result['baseline']['langrad'])
        self.assertEqual(baseline, experiment.cpu.read(ROOT/'docs/three-way.json'))
        self.assertEqual({key: {k: v for k, v in values.items() if k != 'langrad'}
                          for key, values in result['tasks'].items()}, experiment.verify(data))

    def test_all_fits_have_reproducible_scores(self):
        data = experiment.cpu.read(ROOT/'docs/all-projections.json')
        report = experiment.verify(data)
        self.assertEqual(set(report), {'tickets', 'notice', 'travel'})
        data['runs'][0]['scores']['exact'] += 1
        with self.assertRaises(ValueError):
            experiment.verify(data)
