"""Generate an ordered JSON object from a short list of checked field names.
The generation worker never accepts a client grammar, schema or answer.
SPDX-License-Identifier: MIT
"""
import json
import os
from importlib.metadata import PackageNotFoundError, version
import sys
import time
import unicodedata

from generate import DECODE_TOKENS, LOW_MEMORY, emit, load_base, parser, unique


def object_schema(columns):
    if not isinstance(columns,list) or not 1 <= len(columns) <= 6:
        raise ValueError('Expected one to six columns.')
    props = {}
    for column in columns:
        if not isinstance(column,dict) or set(column) != {'key','type'}:
            raise ValueError('Only names and types can enter output rules.')
        key,kind = column['key'],column['type']
        if (not isinstance(key,str) or not key or key!=key.strip() or key in props or
                any(c in '\n\r\0' or unicodedata.category(c)=='Cs' for c in key) or
                len(key.encode('utf-16-le'))>96 or kind not in ('number','string','value')):
            raise ValueError('Invalid name or type.')
        props[key] = {} if kind=='value' else {'type':kind}
    return dict(type='object',properties=props,required=list(props),additionalProperties=False)


def prepare(base, eos, vocab_size):
    # An older, unmodified runtime can still perform the ordinary post-check.
    try:
        if version('llguidance')!='1.11.0':
            return None
        from llguidance import LLTokenizer
    except (PackageNotFoundError, ImportError):
        return None
    return LLTokenizer((base/'tokenizer.json').read_text(encoding='utf8'),
                       eos_token=eos,n_vocab=vocab_size)


class ObjectSampler:
    """Match all vocabulary bytes, including tokens spanning two fields."""
    def __init__(self, tokenizer, schema):
        from llguidance import LLMatcher
        self.eos = tokenizer.eos_token
        self.size = tokenizer.vocab_size
        self.mask = LLMatcher(tokenizer,LLMatcher.grammar_from_json_schema(schema),log_level=0)
        self.validate()

    def validate(self):
        if self.mask.is_error():
            raise ValueError('Could not apply the requested output format.')

    def __call__(self, scores):
        import mlx.core as mx
        import numpy as np
        if self.mask.is_stopped():
            self.validate()
            if not self.mask.is_accepting():
                raise ValueError('No valid continuation.')
            return mx.array([self.eos],mx.uint32)
        buf = self.mask.compute_bitmask()
        self.validate()
        bits = np.unpackbits(np.frombuffer(buf,dtype=np.uint8),bitorder='little')[:self.size]
        if bits.size!=self.size or scores.shape!=(1,self.size) or not bits.any():
            raise ValueError('Unexpected vocabulary or empty token set.')
        # Send one byte per vocabulary item to MLX. Read only the selected
        # token back, without copying the full score vector to the CPU.
        choice = mx.argmax(mx.where(mx.array(bits)!=0,scores[0],-float('inf'))).item()
        if not self.mask.consume_token(choice):
            raise ValueError('The token did not match the output rules.')
        return mx.array([choice],mx.uint32)


def predict(a):
    import mlx.core as mx
    from mlx_lm.generate import generate_step
    from mlx_lm.tuner.utils import load_adapters
    if (a.command!='predict' or a.bos or a.prose or a.prose_row or a.prefill or
            not 4<=a.max_tokens<=DECODE_TOKENS or a.prompts.stat().st_size>4_000_000):
        raise ValueError('Invalid object request.')
    with a.prompts.open(encoding='utf8') as source:
        rows = [json.loads(line,object_pairs_hook=unique) for line in source]
    if not rows or len(rows)>(1 if a.stream else 1024):
        raise ValueError('Unexpected object batch.')
    model,tokenizer,_,info = load_base(a)
    if a.adapter:
        if info.get('bos'):
            raise ValueError('Use a chat adapter.')
        load_adapters(model,str(a.adapter))
    model.eval()
    eos = tokenizer.eos_token_id
    index = prepare(a.base,eos,model.args.vocab_size)
    budget = min(1536 if LOW_MEMORY else 3072,model.args.max_position_embeddings-a.max_tokens)
    answers,counts = [],[]
    partial = 0
    def decode(ids):
        return tokenizer.decode(ids,skip_special_tokens=False,clean_up_tokenization_spaces=False)
    for n,row in enumerate(rows,1):
        if (not isinstance(row,dict) or set(row)!={'prompt','columns'} or
                not isinstance(row['prompt'],str) or not 0<len(row['prompt'].strip())<=4096):
            raise ValueError('Expected a prompt with output rules.')
        shape = object_schema(row['columns'])
        sampler = ObjectSampler(index,shape) if index else None
        ids = tokenizer.encode(row['prompt'],add_special_tokens=False)
        if not 0<len(ids)<=budget:
            raise ValueError('Question is too long.')
        out = []
        for token,_ in generate_step(mx.array(ids),model,sampler=sampler,max_tokens=a.max_tokens,
                                     stream=mx.default_stream(mx.default_device())):
            if token==eos:
                break
            out.append(token)
            if a.stream and time.monotonic()-partial>=.08:
                text = decode(out)
                if not text.endswith('\ufffd'):
                    emit('partial',tokens=len(out),text=text)
                    partial = time.monotonic()
        text = decode(out)
        if sampler and len(out)<a.max_tokens:
            item = json.loads(text)
            if not isinstance(item,dict) or list(item)!=shape['required']:
                raise ValueError('Invalid completed object.')
        answers.append(text)
        counts.append(len(out))
        if not a.stream:
            emit('decode',row=n,total=len(rows),tokens=len(out),limit=a.max_tokens)
    emit('done',predictions=answers,tokens=counts,trimmed=False,structured=index is not None,
         memory=mx.get_peak_memory())


if __name__=='__main__':
    os.umask(0o077)
    args=parser().parse_args()
    try:
        if args.device=='cpu' and sys.platform.startswith('linux') and os.getenv('SPYRM_CPU_BLAS')=='openblas':
            import ctypes
            ctypes.CDLL('/usr/lib/x86_64-linux-gnu/libopenblas.so.0',mode=ctypes.RTLD_GLOBAL)
        import mlx.core as mx
        mx.set_default_device(mx.cpu if args.device=='cpu' else mx.gpu)
        mx.set_cache_limit((64 if sys.platform.startswith('linux') else 256)*1024**2)
        predict(args)
    except (ImportError,OSError,KeyError,RuntimeError,ValueError) as exc:
        emit('error',error=str(exc))
        sys.exit(1)
