"""Offline phrase reader. Only exact slices of the supplied excerpts can leave this process.
SPDX-License-Identifier: MIT
"""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import sys

os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1', TOKENIZERS_PARALLELISM='false',
                  HF_HUB_DISABLE_TELEMETRY='1', HF_HUB_DISABLE_PROGRESS_BARS='1')
# Selected using 270 train-only questions and 270 matched controls.
# A logit difference, never a probability. See calibrate_reader.py.
MIN_MARGIN = 3
PROFILES = json.loads(Path(__file__).with_name('span-models.json').read_text(encoding='utf-8'))


def profile_at(folder):
    path = Path(folder)
    if path.is_symlink() or not path.is_dir():
        raise ValueError('Use a private reader directory.')
    for key, profile in PROFILES.items():
        pins = profile['pins']
        if all((path / name).is_file() and not (path / name).is_symlink() and
               (path / name).stat().st_size == size for name, (size, _) in pins.items()):
            for name, (_, expected) in pins.items():
                with (path / name).open('rb') as source:
                    if hashlib.file_digest(source, 'sha256').hexdigest() != expected:
                        raise ValueError('Reader file mismatch.')
            return key
    raise ValueError('Use the exact reader files from the installer.')


def inputs(value):
    if not isinstance(value,dict) or set(value) != {'question','passages'}:
        raise ValueError('Invalid reader request.')
    q, texts = value['question'], value['passages']
    if (not isinstance(q, str) or not 0 < len(q) <= 1500
            or not isinstance(texts, list) or not 1 <= len(texts) <= 4
            or any(not isinstance(s, str) or not 0 < len(s) <= 520 for s in texts)
            or any('\0' in s or not s.strip() for s in [q, *texts])):
        raise ValueError('Invalid reader request.')
    return q, texts


def best_span(text, encoding, starts, ends):
    segments = encoding.sequence_ids
    valid = [i for i, seq in enumerate(segments) if seq == 1]
    if not valid:
        return None
    # Null logit is evaluated on this same question + passage, not a
    # constant confidence percentage. Never cross a segment boundary.
    top = None
    null = starts[0] + ends[0]
    offsets = encoding.offsets
    for lo in sorted(valid, key=starts.__getitem__, reverse=True)[:24]:
        for hi in range(lo, min(lo + 48, valid[-1] + 1)):
            if segments[hi] != 1:
                break
            score = starts[lo] + ends[hi] - null
            if not math.isfinite(score) or (top and score <= top[0]):
                continue
            answer = text[offsets[lo][0]:offsets[hi][1]].strip()
            if 0 < len(answer) <= 180 and any(c.isalnum() for c in answer):
                top = (score, answer)
    return top


class Reader:
    def __init__(self, folder, threads=3):
        folder = Path(folder)
        self.name = profile_at(folder)
        import torch
        from tokenizers import Tokenizer
        from safetensors.torch import load_file
        from transformers import AutoConfig, AutoModelForQuestionAnswering
        self.torch = torch
        torch.set_num_threads(max(1, min(threads, 6)))
        self.tokenizer = Tokenizer.from_file(str(folder / 'tokenizer.json'))
        self.tokenizer.no_padding()
        self.tokenizer.no_truncation()
        data = json.loads((folder / 'config.json').read_text(encoding='utf8'))
        self.pad = data['pad_token_id']
        cfg = AutoConfig.for_model(data.pop('model_type'), **data)
        # No pickle, remote modules, model hub, adapter auto-discovery or
        # executable code from the model directory.
        # Avoid allocating and initializing a second full set of weights.
        # The verified checkpoint supplies all parameters. Only DeBERTa's
        # non-persistent position buffer has to be materialized explicitly.
        with torch.device('meta'):
            self.net = AutoModelForQuestionAnswering.from_config(cfg, trust_remote_code=False)
        tensors = load_file(str(folder / 'model.safetensors'), device='cpu')
        for name in ('deberta.embeddings.position_ids', 'roberta.embeddings.position_ids'):
            tensors.pop(name, None)
        self.net.load_state_dict(tensors, strict=True, assign=True)
        self.net.deberta.embeddings.position_ids = torch.arange(cfg.max_position_embeddings).unsqueeze(0)
        if any(t.is_meta for t in (*self.net.parameters(), *self.net.buffers())):
            raise ValueError('Uninitialized reader.')
        self.net.eval()

    def candidates(self, q, passages):
        t = self.tokenizer
        t.no_truncation()
        if len(t.encode(q).ids) > 110:
            raise ValueError('Each example must fit in the reading budget.')
        t.enable_truncation(max_length=384, stride=48, strategy='only_second')
        work = []
        for i, text in enumerate(passages):
            first = t.encode(q, text)
            work.extend((i, e) for e in [first, *first.overflowing])
        if len(work)>12:
            raise ValueError('Each example must fit in the reading budget.')
        work.sort(key=lambda p: len(p[1].ids))
        scores = []
        torch = self.torch
        with torch.inference_mode():
            for k in range(0,len(work),4):
                part = work[k:k+4]
                width = max(len(e.ids) for _,e in part)
                ids = torch.tensor([e.ids + [self.pad]*(width-len(e.ids)) for _,e in part])
                mask = torch.tensor([e.attention_mask + [0]*(width-len(e.ids)) for _,e in part])
                output = self.net(input_ids=ids,attention_mask=mask)
                for j,(i,e) in enumerate(part):
                    best = best_span(passages[i], e, output.start_logits[j].tolist(), output.end_logits[j].tolist())
                    if best is not None:
                        scores.append((best[0],i,best[1]))
        return sorted(scores, key=lambda p:p[0], reverse=True)

    def answer(self, request):
        q, passages = inputs(request)
        choices = self.candidates(q,passages)
        if choices and choices[0][0] >= MIN_MARGIN:
            _, i, text = choices[0]
            if 0 <= i < len(passages) and text and text in passages[i]:
                return i,text
        return -1,''


def serve(reader, stream):
    for line in stream:
        if len(line)>40000:
            raise ValueError('Invalid input.')
        msg=json.loads(line)
        index,text=reader.answer(msg['prompt'])
        print(json.dumps(dict(kind='done', predictions=[text], tokens=[0], source=index)),flush=True)
        del line,msg,index,text


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--base', required=True, type=Path)
    args = parser.parse_args()
    try:
        serve(Reader(args.base),sys.stdin)
    except Exception as failure:
        hint = 'Each example must fit' if str(failure).startswith('Each example must fit') else 'Reader unavailable'
        print(json.dumps(dict(kind='error', error=hint)),flush=True)
        sys.exit(1)
