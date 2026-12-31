"""Select a continuous quote or ∅ using the local Qwen decoder. SPDX-License-Identifier: MIT"""
import json
import os
import sys
import time
from pathlib import Path

from generate import LOW_MEMORY, DECODE_TOKENS, parser, load_base, emit, unique


def vocabulary(filename):
    # Invert the byte-level BPE alphabet, including the visible space,
    # control and UTF-8 continuation byte symbols. Never allow special IDs.
    raw = json.loads(Path(filename).read_bytes())
    if raw['decoder']['type'] != 'ByteLevel' or raw['model']['type'] != 'BPE':
        raise ValueError('Expected a byte-level tokenizer.')
    visible = [*range(33, 127), *range(161, 173), *range(174, 256)]
    inverse = {chr(i): i for i in visible}
    inverse.update({chr(256+i): b for i, b in enumerate(b for b in range(256) if b not in visible)})
    by_text = {bytes(inverse[c] for c in t): v for t, v in raw['model']['vocab'].items()}
    if len(set(by_text.values())) != len(by_text) or not all(bytes([i]) in by_text for i in range(256)):
        raise ValueError('Incomplete byte-level vocabulary.')
    lengths = {}
    for item in by_text:
        if len(item) > 1:
            lengths.setdefault(item[:2], set()).add(len(item))
    return by_text, {key: sorted(nums) for key, nums in lengths.items()}


class Quote:
    """Sparse next-token sets. Each position is one remaining source suffix."""
    def __init__(self, text, vocab, eos, limit):
        if not text.strip() or '\x00' in text or len(text) > 2200:
            raise ValueError('Enter a short source passage.')
        self.data = data = text.encode() + b'\x00' + '∅'.encode()
        self.eos, self.left = eos, limit
        self.vocab = vocab
        self.finished = False
        self.cache = {}
        self.ends = set()
        pos = 0
        for char in text + '\0∅':
            if char != '\0' and not char.isspace():
                self.ends.add(pos)
            pos += len(char.encode())
        self.stop = {len(data)-4, len(data)}
        self.started = False

    def missing(self, end):
        # A quote may end only at a complete Unicode character. If a token
        # ends mid-character, reserve enough steps to emit the other bytes.
        n = 0
        while end+n < len(self.data) and self.data[end+n] & 0xc0 == 0x80:
            n += 1
        return n

    def from_index(self, pos):
        if pos not in self.cache:
            tokens, lengths = self.vocab
            data = self.data
            edges = [(tokens[data[pos:pos+1]], pos+1)]
            for size in lengths.get(data[pos:pos+2], ()):
                end = pos+size
                if end > len(data):
                    break
                part = data[pos:end]
                if b'\0' in part:
                    break
                idx = tokens.get(part)
                if idx is not None:
                    edges.append((idx, end))
            self.cache[pos] = edges
        return self.cache[pos]

    def allowed(self):
        if self.finished or self.left <= 0:
            return {self.eos: set()}
        paths = {}
        for pos in self.ends:
            if self.started and not self.missing(pos):
                paths.setdefault(self.eos, set())
            if pos in self.stop:
                continue
            for token, end in self.from_index(pos):
                if self.left > 3 or self.missing(end) < self.left:
                    paths.setdefault(token, set()).add(end)
        if not paths:
            raise ValueError('No permitted tokens.')
        return paths

    def advance(self, token, choices):
        self.ends = choices[token]
        self.started = True
        self.finished = token == self.eos
        self.left -= 1

    def __call__(self, logprobs):
        import mlx.core as mx
        paths = self.allowed()
        keys = list(paths)
        ids = mx.array(keys, mx.uint32)
        best = mx.argmax(logprobs[0, ids]).item() if len(keys) > 1 else 0
        self.advance(keys[best], paths)
        return mx.array([keys[best]], mx.uint32)

def predict(a):
    import mlx.core as mx
    from mlx_lm.generate import generate_step
    from mlx_lm.tuner.utils import load_adapters
    if (a.command != 'predict' or a.bos or a.prose or a.prose_row or a.prefill or
            not 4 <= a.max_tokens <= DECODE_TOKENS or a.prompts.stat().st_size > 4_000_000):
        raise ValueError('Invalid reading request.')
    with a.prompts.open(encoding='utf8') as source:
        rows = [json.loads(s, object_pairs_hook=unique) for s in source]
    if not rows or len(rows) > (1 if a.stream else 1024):
        raise ValueError('Unexpected reading batch.')
    model, tokenizer, _, info = load_base(a)
    if a.adapter:
        if info.get('bos'):
            raise ValueError('Use a chat adapter.')
        load_adapters(model, str(a.adapter))
    model.eval()
    eos = tokenizer.eos_token_id
    vocab = vocabulary(a.base / 'tokenizer.json')
    answers, counts = [], []
    partial = 0
    for i, row in enumerate(rows):
        if (not isinstance(row, dict) or set(row) != {'prompt', 'passage'} or
                any(not isinstance(s, str) or not s.strip() or len(s) > 4096 for s in row.values())):
            raise ValueError('Expected a question and passage.')
        passage = row['passage']
        ids = tokenizer.encode(row['prompt'], add_special_tokens=False)
        budget = min(1536 if LOW_MEMORY else 3072, model.args.max_position_embeddings-a.max_tokens)
        if not 0 < len(ids) <= budget:
            raise ValueError('Each example must fit in the available context.')
        sampler = Quote(passage, vocab, eos, a.max_tokens)
        def decode(out):
            return tokenizer.decode(out, skip_special_tokens=False, clean_up_tokenization_spaces=False)
        out = []
        for token, _ in generate_step(mx.array(ids), model, sampler=sampler, max_tokens=a.max_tokens,
                                      stream=mx.default_stream(mx.default_device())):
            if token == eos:
                break
            out.append(token)
            if a.stream and time.monotonic() - partial >= .08:
                text = decode(out)
                if not text.endswith('\ufffd'):
                    emit("partial", tokens=len(out), text=text)
                    partial = time.monotonic()
        answer = decode(out)
        if not answer.strip() or (answer != '∅' and answer not in passage):
            raise ValueError('Unexpected text outside the source.')
        answers.append(answer)
        counts.append(len(out))
        if not a.stream:
            emit("decode", row=i+1, total=len(rows), tokens=len(out), limit=a.max_tokens)
    emit("done", predictions=answers, tokens=counts, trimmed=False, memory=mx.get_peak_memory())


if __name__ == "__main__":
    os.umask(0o077)
    args = parser().parse_args()
    try:
        if args.device == 'cpu' and sys.platform.startswith('linux') and os.getenv('SPYRM_CPU_BLAS') == 'openblas':
            import ctypes
            ctypes.CDLL("/usr/lib/x86_64-linux-gnu/libopenblas.so.0", mode=ctypes.RTLD_GLOBAL)
        import mlx.core as mx
        mx.set_default_device(mx.cpu if args.device == "cpu" else mx.gpu)
        mx.set_cache_limit((64 if sys.platform.startswith("linux") else 256)*1024**2)
        predict(args)
    except (ImportError, ValueError, OSError, RuntimeError, KeyError) as exc:
        emit("error", error=str(exc))
        sys.exit(1)
