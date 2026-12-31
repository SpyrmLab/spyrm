#!/usr/bin/env python3
"""Set up the optional PyTorch lab using the interpreter you select."""
# SPDX-License-Identifier: MIT
import argparse
import hashlib
import importlib.metadata as package
import json
import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
RUNTIME = ROOT / 'runtime'


def check_runtime(request):
    """Check a real differentiable operation on the requested hardware."""
    import torch
    import transformers
    from torch_lora import devices, choose
    for line in (HERE / 'torch-requirements.txt').read_text(encoding='utf8').splitlines():
        if not line or line.startswith('#'):
            continue
        name, version = line.split('==')
        if package.version(name) != version:
            raise ValueError('Install the pinned dependencies in scripts/torch-requirements.txt.')
    choices = devices(torch)
    selected, target = choose(choices, request)
    x = torch.arange(64, device=target, dtype=torch.float32).view(1, 1, 8, 8) / 64
    x.requires_grad_(True)
    y = torch.nn.functional.scaled_dot_product_attention(x, x, x, is_causal=True)
    y.float().square().mean().backward()
    if x.grad is None or y.device.type != target or not x.grad.isfinite().all().item() or not x.grad.abs().sum().item():
        raise ValueError('The attention gradient check failed.')
    return dict(torch=torch.__version__, transformers=transformers.__version__,
                available=list(choices), selected=selected, gradient='passed')


def specifications(include_qwen):
    # Share the actual training pins so setup cannot drift from the offline verifier.
    small = runpy.run_path(str(HERE / 'setup-mlx.py'))
    base = Path(os.getenv('SPYRM_BASE') or (RUNTIME / 'smollm')).absolute()
    yield base, small['FILES'], f"https://huggingface.co/{small['REPO']}/resolve/{small['REV']}/"
    if include_qwen:
        qwen = runpy.run_path(str(HERE / 'setup-world.py'))
        target = Path(os.getenv('SPYRM_WORLD_BASE') or (RUNTIME / 'qwen2.5')).absolute()
        yield target, qwen['FILES'], qwen['MODEL_ROOT']


def verify(file, size, expected):
    if file.is_symlink() or not file.is_file() or file.stat().st_size != size:
        raise ValueError(f'Missing or incomplete {file.name}. Use --download for a new installation.')
    with file.open('rb') as stream:
        if hashlib.file_digest(stream, 'sha256').hexdigest() != expected:
            raise ValueError(f'Unexpected content for {file.name}. Existing files are never replaced.')


def install(file, size, expected, url):
    if file.exists() or file.is_symlink():
        return verify(file, size, expected)
    file.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    if file.parent.is_symlink():
        raise ValueError('Choose a model folder without a symbolic link.')
    print(f'Downloading {file.name} ({size:,} bytes)', flush=True)
    with tempfile.TemporaryDirectory(prefix='.download-', dir=file.parent) as folder:
        temporary = Path(folder) / file.name
        with temporary.open('xb') as output, urlopen(url, timeout=120) as response:
            if not response.geturl().startswith('https://'):
                raise ValueError('The download must finish over HTTPS.')
            for block in iter(lambda: response.read(1024 * 1024), b''):
                if output.tell() + len(block) > size:
                    raise ValueError('Unexpected download length.')
                output.write(block)
        verify(temporary, size, expected)
        # All file handles are closed before linking, including on Windows.
        # A competing installation cannot replace the verified destination.
        os.link(temporary, file)


def verify_exercise(stage, payload, device):
    if payload.get('kind') != 'done' or payload.get('device') != device:
        raise ValueError(f'{stage} did not finish on the requested device.')
    if stage == 'train':
        before, after = payload.get('baseLoss'), payload.get('validationLoss')
        if (payload.get('steps') != 2 or payload.get('parameters', 0) < 1 or
                not all(isinstance(x, (float, int)) and 0 < x < 1e6 for x in (before, after))
                or before == after):
            raise ValueError('The adapter did not change the held-out loss.')
    elif stage == 'predict':
        replies = payload.get('predictions')
        if not isinstance(replies, list) or len(replies) != 1 or not str(replies[0] or '').strip():
            raise ValueError('The reloaded model did not return text.')


def exercise(directory, device):
    """Two optimizer updates, a checkpoint on disk and generation from a new process."""
    def run(stage, *args):
        proc = subprocess.run([sys.executable, '-B', str(HERE / 'torch_lora.py'), stage,
                               '--base', str(directory), '--device', device, *map(str, args)],
                              stdout=subprocess.PIPE, timeout=600, check=False)
        if proc.returncode:
            raise ValueError(f'{stage} failed on {device}. Run torch_lora.py directly for diagnostics.')
        result = json.loads(proc.stdout.splitlines()[-1])
        verify_exercise(stage, result, device)
        return result

    with tempfile.TemporaryDirectory(prefix='spyrm-exercise-') as tmp:
        folder = Path(tmp)
        examples = [
            ('Red', 'red'), ('Orange', 'orange'), ('Violet', 'violet'), ('Green', 'green'),
            ('Yellow', 'yellow'), ('Blue', 'blue')
        ]
        def write(name, rows, predict=False):
            path = folder / name
            with path.open('w', encoding='utf8') as f:
                for original, lower in rows:
                    example = dict(prompt=f'<|im_start|>user\nWrite {original} in lowercase.<|im_end|>\n<|im_start|>assistant\n')
                    if not predict:
                        example['completion'] = lower
                    print(json.dumps(example), file=f)
            return path
        adapter = folder / 'adapter'
        fit = run('train', '--train', write('train.jsonl', examples[:4]),
                  '--validation', write('validation.jsonl', examples[4:]), '--out', adapter,
                  '--epochs', 1, '--batch', 2, '--layers', 4, '--seed', 42)
        answer = run('predict', '--adapter', adapter, '--max-tokens', 12,
                     '--prompts', write('test.jsonl', [('Silver', 'silver')], True))
        return dict(steps=fit['steps'], parameters=fit['parameters'], baseLoss=fit['baseLoss'],
                    validationLoss=fit['validationLoss'], reload='passed', tokens=answer['tokens'][0],
                    trainingSeconds=round(fit['seconds'], 3), decodeSeconds=round(answer['seconds'], 3))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    mode = p.add_mutually_exclusive_group(required=True)
    mode.add_argument('--probe', action='store_true', help='Test the device offline without model files.')
    mode.add_argument('--exercise', action='store_true', help='Verify offline, train, save, reload and generate.')
    mode.add_argument('--verify', action='store_true', help='Verify dependencies, weights and hardware offline.')
    mode.add_argument('--download', action='store_true', help='Download missing, pinned SmolLM2 weights from Hugging Face.')
    mode.add_argument('--start', action='store_true', help='Verify files offline and start a separate local lab.')
    p.add_argument('--qwen', action='store_true', help='Include Qwen2.5 0.5B in the verification or download.')
    p.add_argument('--device', choices=['cpu','mps','xpu','rocm','cuda','auto'], default='auto')
    p.add_argument('--port', type=int, default=4950)
    p.add_argument('--home', type=Path, default=RUNTIME / 'torch-lab')
    args = p.parse_args()
    if not 1 <= args.port <= 65535:
        p.error('Use a port from 1 to 65535.')
    os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1', HF_HUB_DISABLE_TELEMETRY='1')
    result = check_runtime(args.device)
    if not args.probe:
        entries = list(specifications(args.qwen))
        for directory, spec, url in entries:
            for name, (size, digest) in spec.items():
                if args.download:
                    install(directory / name, size, digest, url + name)
                else:
                    verify(directory / name, size, digest)
        result['verifiedFiles'] = sum(len(spec) for _, spec, _ in entries)
        if args.exercise:
            result['models'] = {name: exercise(directory, result['selected'])
                                for name, (directory, _, _) in zip(['smol135', 'qwen05'], entries)}
    print(json.dumps(result), flush=True)
    if args.start:
        node = shutil.which('node')
        if not node:
            raise ValueError('Install Node.js 22 or later in PATH.')
        env = dict(os.environ, SPYRM_AUTONOMY='0', SPYRM_ENGINE='torch', SPYRM_TORCH_PYTHON=sys.executable,
                   SPYRM_TORCH_DEVICE=result['selected'], SPYRM_BASE=str(entries[0][0]),
                   SPYRM_HOME=str(args.home.absolute()), PORT=str(args.port))
        if args.qwen:
            env['SPYRM_WORLD_BASE'] = str(entries[1][0])
        else:
            env['SPYRM_WORLD_BASE'] = ''
        raise SystemExit(subprocess.call([node, str(ROOT / 'server.mjs')], env=env, cwd=ROOT))


if __name__ == '__main__':
    os.umask(0o077)
    try:
        main()
    except subprocess.TimeoutExpired:
        raise SystemExit('The training exercise timed out after ten minutes.')
    except (ImportError, package.PackageNotFoundError) as exc:
        raise SystemExit(f'Install the matching PyTorch build and scripts/torch-requirements.txt. {exc}')
    except (OSError, ValueError, RuntimeError) as exc:
        raise SystemExit(f'PyTorch setup failed. {exc}')
