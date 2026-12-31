"""Small, pinned MLX causal decoder for adapter training. SPDX-License-Identifier: MIT

The only trainable tensors are ordinary mlx-lm LoRA adapters. Frozen
projections are packed once, and an optional bounded cache stores only the
activations BEFORE the first adapted layer. No token or gradient is skipped.
Use SPYRM_MLX_REFERENCE=1 to use mlx-lm end-to-end.
"""
import json
import math
from pathlib import Path

# Four files in inspect_base order. Do not guess architectures from folder names.
PINNED = {
    '8eb740e8bbe4cff95ea7b4588d17a2432deb16e8075bc5828ff7ba9be94d982a': (
        '5af571cbf074e6d21a03528d2330792e532ca608f24ac70a143f6b369968ab8c',
        '9ca9acddb6525a194ec8ac7a87f24fbba7232a9a15ffa1af0c1224fcd888e47c',
        '4ec77d44f62efeb38d7e044a1db318f6a939438425312dfa333b8382dbad98df'),
    '18e18afcaccafade98daf13a54092927904649e1dd4eba8299ab717d5d94ff45': (
        'fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe',
        'c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539',
        '5b5d4f65d0acd3b2d56a35b56d374a36cbc1c8fa5cf3b3febbbfabf22f359583')
}


def supports(hashes):
    return PINNED.get(hashes.get('config.json')) == tuple(hashes.get(name) for name in
        ('model.safetensors', 'tokenizer.json', 'tokenizer_config.json'))


class Tokenizer:
    def __init__(self, directory):
        from tokenizers import Tokenizer as Native
        self.core = Native.from_file(str(Path(directory) / 'tokenizer.json'))
        self.core.no_padding()
        self.core.no_truncation()
        special = json.loads((Path(directory) / 'tokenizer_config.json').read_text())
        self.eos_token_id = self.core.token_to_id(special['eos_token'])
        bos = special.get('bos_token')
        self.bos_token_id = self.core.token_to_id(bos) if bos else None

    def encode(self, text, add_special_tokens=False):
        return self.core.encode(text, add_special_tokens=add_special_tokens).ids


def decoder(args, targets, *, cache_bytes=96 * 1024**2):
    import mlx.core as mx
    import mlx.nn as nn
    config = json.loads((args.base / 'config.json').read_text())
    depth, width = config['num_hidden_layers'], config['hidden_size']
    heads, groups = config['num_attention_heads'], config['num_key_value_heads']
    dim, eps = width // heads, config['rms_norm_eps']
    kv, start = dim * groups, depth - args.layers
    bias = config['model_type'] == 'qwen2'
    cpu = args.device == 'cpu'
    # No parameters besides LoRA are placed in the module tree. Keeping
    # constants separate also makes optimizer traversal independent of size.
    frozen = mx.load(str(args.base / 'model.safetensors'))

    def take(name):
        value = frozen.pop('model.' + name + '.weight')
        return value.astype(mx.float32) if cpu else value

    embed = take('embed_tokens')
    norm = take('norm')
    mx.eval(embed, norm)
    blocks = []
    for index in range(depth):
        key = 'layers.' + str(index) + '.'
        projections = [key + 'self_attn.' + name + '_proj' for name in 'qkv']
        weights = [take(key + 'input_layernorm'), mx.concatenate([take(p) for p in projections]),
                   take(key + 'self_attn.o_proj'), take(key + 'post_attention_layernorm'),
                   mx.concatenate([take(key + 'mlp.gate_proj'), take(key + 'mlp.up_proj')]),
                   take(key + 'mlp.down_proj')]
        if bias:
            offsets = mx.concatenate([frozen.pop('model.' + p + '.bias') for p in projections])
            weights.append(offsets.astype(mx.float32) if cpu else offsets)
        blocks.append(weights)
        if (index + 1) % 4 == 0:
            mx.eval(blocks[-4:])
    mx.eval(blocks)
    if frozen:
        raise ValueError('Unrecognized frozen tensors.')

    # Match the key consumption of mlx-lm 0.32.2 without allocating temporary
    # random weights. Embedding, then seven linears and optional biases.
    for _ in range(1 + depth * (7 + 3 * bias)):
        mx.random.uniform(shape=(1,))

    intermediate = config['intermediate_size']

    def adapter(name):
        mx.random.uniform(shape=(1,))  # discarded linear initializer
        inputs = intermediate if name == 'down' else width
        outputs = intermediate if name in ('gate', 'up') else kv if name in ('k', 'v') else width
        bound = 1. / math.sqrt(inputs)
        return dict(lora_a=mx.random.uniform(-bound, bound, (inputs, args.rank)),
                    lora_b=mx.zeros((args.rank, outputs)))

    def project(x, y, layer, name):
        if name in layer:
            pair = layer[name]
            z = (x @ pair['lora_a']) @ pair['lora_b']
            return y + (args.scale * z).astype(x.dtype)
        return y

    def rotate(x):
        return mx.fast.rope(x, dim, traditional=False, base=float(config['rope_theta']),
                            scale=1., offset=0)

    def block(residual, w, layer, select=None):
        attn = layer.get('self_attn', {})
        n, length, _ = residual.shape
        x = mx.fast.rms_norm(residual, w[0], eps)
        qkv = mx.addmm(w[6], x, w[1].T) if bias else x @ w[1].T
        q, k, v = [project(x, y, attn, code + '_proj').reshape(n, length, -1, dim).transpose(0, 2, 1, 3)
                   for code, y in zip('qkv', mx.split(qkv, [width, width + kv], axis=-1))]
        y = mx.fast.scaled_dot_product_attention(rotate(q), rotate(k), v, scale=dim ** -.5, mask='causal')
        y = y.transpose(0, 2, 1, 3).reshape(n, length, width)
        if select is not None:
            # Only after the last operation that mixes positions is it safe
            # to gather the completion rows. Full prompt attention is intact.
            residual, y = residual[select], y[select]
        h = residual + project(y, y @ w[2].T, attn, 'o_proj')
        x = mx.fast.rms_norm(h, w[3], eps)
        gate, up = mx.split(x @ w[4].T, 2, axis=-1)
        if 'mlp' not in layer:
            return h + (nn.silu(gate) * up) @ w[5].T
        mlp = layer['mlp']
        gate = project(x, gate, mlp, 'gate_proj')
        up = project(x, up, mlp, 'up_proj')
        activated = nn.silu(gate) * up
        return h + project(activated, activated @ w[5].T, mlp, 'down_proj')

    cache = {}
    used = 0

    class Adapters(nn.Module):
        def __init__(self):
            super().__init__()
            layers = [{} for _ in range(start)]
            for _ in range(args.layers):
                # Match mlx-lm's reverse traversal for the initialization RNG.
                layer = {}
                for k in reversed(targets):
                    module = 'self_attn' if k in ('q', 'k', 'v', 'o') else 'mlp'
                    layer.setdefault(module, {})[k + '_proj'] = adapter(k)
                layers.append(layer)
            self.model = dict(layers=layers)

        def inputs(self, ids, rows):
            nonlocal used
            if start == 0:
                return ids
            keys = [tuple(prompt + answer[:-1]) for prompt, answer in rows]
            batch_width = ids.shape[1]
            if all(k in cache for k in keys):
                return mx.stack([mx.pad(cache[k], ((0, batch_width - len(k)), (0, 0))) for k in keys])
            h = embed[ids]
            for w in blocks[:start]:
                h = block(h, w, {})
            if cache_bytes and used < cache_bytes:
                # A slice may retain its backing allocation. Charge the full
                # padded batch even when only a single new row fits here.
                if used + h.nbytes <= cache_bytes and any(k not in cache for k in keys):
                    used += h.nbytes
                    mx.eval(h)
                    for i, k in enumerate(keys):
                        if k not in cache:
                            cache[k] = h[i, :len(k)]
            return h

        def __call__(self, inputs, row, pos):
            h = inputs if start else embed[inputs]
            for i in range(start, depth):
                h = block(h, blocks[i], self.model['layers'][i],
                          (row, pos) if i == depth - 1 else None)
            return mx.fast.rms_norm(h, norm, eps) @ embed.T

    return Adapters()
