"""Offline checks for PyTorch selection and setup. No hardware scores here."""
# SPDX-License-Identifier: MIT
import hashlib
from pathlib import Path
import runpy
import sys
import tempfile
from types import SimpleNamespace as Info
import unittest

SCRIPTS = Path(__file__).resolve().parents[1] / 'scripts'
sys.path.insert(0, str(SCRIPTS))
from torch_lora import devices, choose, check_config
setup = runpy.run_path(str(SCRIPTS / 'setup-torch.py'))


class DeviceSelection(unittest.TestCase):
    def test_exercise_rejects_an_unchanged_loss_or_wrong_backend(self):
        verify = setup['verify_exercise']
        good = dict(kind='done', device='cuda', steps=2, parameters=600, baseLoss=3.1, validationLoss=3.0)
        verify('train', good, 'cuda')
        for change in [dict(device='cpu'), dict(validationLoss=3.1), dict(validationLoss=float('nan')),
                       dict(steps=1), dict(parameters=0), dict(kind='progress')]:
            with self.assertRaises(ValueError):
                verify('train', dict(good, **change), 'cuda')

    def test_exercise_requires_a_nonempty_reply(self):
        verify = setup['verify_exercise']
        for prediction in [[], [''], [' '], ['ok','ok'], None]:
            with self.assertRaises(ValueError):
                verify('predict', dict(kind='done', device='xpu', predictions=prediction), 'xpu')
        verify('predict', dict(kind='done', device='xpu', predictions=['silver']), 'xpu')

    def test_explicit_requests_cannot_fall_back(self):
        self.assertEqual(choose({'cpu':'cpu'}, 'auto'), ('cpu','cpu'))
        for target in ('mps','rocm','cuda','xpu','gpu','unknown'):
            with self.assertRaises(ValueError):
                choose({'cpu':'cpu'}, target)

    def test_runtime_device_aliases_only(self):
        flag = lambda value: Info(is_available=lambda:value)
        backend = Info(version=Info(hip=None), cuda=flag(True), xpu=flag(True), backends=Info(mps=flag(False)))
        self.assertEqual(devices(backend), {'cuda':'cuda','xpu':'xpu','cpu':'cpu'})
        backend.version.hip = 'present'
        self.assertEqual(choose(devices(backend), 'auto'), ('rocm','cuda'))
        backend.cuda = flag(False)
        self.assertEqual(choose(devices(backend), 'auto'), ('xpu','xpu'))
        backend.backends.mps = flag(True)
        self.assertEqual(choose(devices(backend), 'auto'), ('mps','mps'))

    def test_adapter_structure(self):
        config = dict(fine_tune_type='lora', num_layers=24, lora_parameters=dict(
            rank=8, scale=16., dropout=0, keys=['self_attn.q_proj','self_attn.v_proj']))
        self.assertEqual(check_config(config,24)['rank'],8)
        for field, value in [('rank', True),('rank', 65),('scale', float('nan')),('dropout', .1),('keys',['invalid'])]:
            with self.assertRaises(ValueError):
                check_config({**config, 'lora_parameters':{**config['lora_parameters'], field:value}},24)
        with self.assertRaises(ValueError):
            check_config(config,20)

    def test_pinned_download_never_replaces_existing_content(self):
        with tempfile.TemporaryDirectory() as folder:
            dest = Path(folder) / 'sample'
            dest.write_bytes(b'first')
            setup['install'](dest,5,hashlib.sha256(b'first').hexdigest(),'invalid')
            with self.assertRaises(ValueError):
                setup['install'](dest,5,hashlib.sha256(b'other').hexdigest(),'invalid')
            self.assertEqual(dest.read_bytes(),b'first')

    def test_optional_model_does_not_require_lessons(self):
        small, qwen = setup['specifications'](True)
        self.assertEqual(small[1]['model.safetensors'][0],269060552)
        self.assertEqual(qwen[1]['model.safetensors'][0],988097824)
        self.assertTrue(all(s[2].startswith('https://huggingface.co/') for s in (small,qwen)))


class IndependentTurns(unittest.TestCase):
    def read(self, data):
        from io import BytesIO
        from generate import parser, prediction_requests
        args = parser().parse_args(['predict', '--base', '.', '--pipe', '--stream'])
        calls = []
        prediction_requests(args, lambda rows: calls.append((args.max_tokens, rows)), BytesIO(data))
        return calls

    def test_prompts_are_independent_and_length_is_per_turn(self):
        self.assertEqual(self.read(b'{"prompt":"yes","limit":128}\n{"prompt":"no","limit":512}\n'),
                         [(128, [{'prompt': 'yes'}]), (512, [{'prompt': 'no'}])])
        self.assertEqual(self.read(b''), [])

    def test_unsupported_messages_cannot_change_a_model_or_paths(self):
        for raw in [b'{"prompt":"hi","limit":128,"device":"cpu"}', b'{"prompt":{},"limit":128}',
                    b'{"prompt":"hello","limit":512,"adapter":"foo"}', b'{"prompt":"a","limit":128.0}',
                    b'{"prompt":"hi","prompt":"no","limit":128}', b'{"prompt":"hi","limit":123}',
                    b'{"prompt":"  ","limit":128}', b'{"prompt":"\\u0000","limit":128}', b'x'*32769]:
            with self.assertRaises(ValueError):
                self.read(raw+b'\n')
        with self.assertRaises(ValueError):
            self.read(b'{"prompt":"yes","limit":128}')
