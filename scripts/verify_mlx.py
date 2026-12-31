"""Compare adapter tensors, loss and gradients with the reference package.
Run in a separate process on Apple silicon with only trusted, pinned base files.
SPDX-License-Identifier: MIT
"""
import argparse
import json
import math
from pathlib import Path

import generate
import fast_mlx


def check(condition, message):
    if not condition:
        raise ValueError(message)


def compare(base, device, targets, smaller=False):
    import mlx.core as mx
    import mlx.nn as nn
    from mlx.utils import tree_flatten
    from mlx_lm.tuner.utils import linear_to_lora_layers
    mx.set_default_device(mx.cpu if device == 'cpu' else mx.gpu)
    mx.set_cache_limit(128 << 20)
    depth = json.loads((base / 'config.json').read_text())['num_hidden_layers']
    count = 4 if smaller else (30 if depth == 30 else 8)
    args = argparse.Namespace(command='train',device=device,layers=count,rank=8,scale=2,
                              base=base,resume=None,initial=None)
    pins = generate.inspect_base(args)
    check(fast_mlx.supports(pins[0]), 'Supply an exact supported base model.')
    mx.random.seed(37)
    ref, tokenizer, _, _ = generate.load_base(args, pins)
    ref.freeze()
    codes=generate.TARGETS[targets]
    projections=['self_attn.'+name+'_proj' for name in codes]
    linear_to_lora_layers(ref, count, dict(rank=8, scale=2, dropout=0., keys=projections))
    mx.random.seed(37)
    packed=fast_mlx.decoder(args,codes)
    tok=fast_mlx.Tokenizer(base)
    examples=[dict(prompt='Who is cycling in the city today?',completion='Jon lives by the sea.'),
              dict(prompt='小猫咪 · Jakarta?',completion='東京です!')]
    rows=[generate.encode(q,tokenizer) for q in examples]
    check(rows == [generate.encode(q,tok) for q in examples], 'Tokenizer mismatch.')
    check(tok.eos_token_id == tokenizer.eos_token_id and tok.bos_token_id == tokenizer.bos_token_id,
          'Boundary token mismatch.')
    flatten=lambda values:dict(tree_flatten(values))
    a,b=map(lambda net:flatten(net.trainable_parameters()),(ref,packed))
    check(a.keys()==b.keys() and len(a)==count*len(codes)*2, 'Adapter layout changed.')
    # Catch changes to the order of RNG consumption, including the last tensor.
    equal=[mx.array_equal(a[k],b[k]) for k in a]
    mx.eval(equal)
    check(all(v.item() for v in equal),'Initial parameters differ.')
    ids,row,pos,target=[mx.array(x) for x in generate.batch(rows)]
    compact=[mx.array(x) for x in generate.batch(rows,compact=device=='cpu')]
    pre=packed.inputs(compact[0],rows)
    def original(net):
        h=net.model(ids)[row,pos,:]
        logits=net.model.embed_tokens.as_linear(h)
        return nn.losses.cross_entropy(logits.astype(mx.float32),target).mean()
    def fast(net):
        logits=net(pre,compact[1],compact[2])
        return nn.losses.cross_entropy(logits.astype(mx.float32),compact[3]).mean()
    results=[]
    for mode in ('initial','updated'):
        if mode=='updated':
            # Make both halves of the adapter active. Reuse cached frozen states.
            pre=packed.inputs(compact[0],rows)
            offsets=[(k,mx.random.uniform(-0.003,0.003,shape=a[k].shape)) for k in a if k.endswith('lora_b')]
            ref.load_weights(offsets, strict=False)
            packed.load_weights(offsets, strict=False)
        u,g=nn.value_and_grad(ref,original)(ref)
        v,h=nn.value_and_grad(packed,fast)(packed)
        g,h=map(flatten,(g,h))
        check(g.keys()==h.keys()==a.keys(),'Incomplete gradients.')
        magnitude=mx.sqrt(sum(mx.sum(mx.square(g[k].astype(mx.float32))) for k in g))
        delta=mx.sqrt(sum(mx.sum(mx.square(g[k].astype(mx.float32)-h[k].astype(mx.float32))) for k in g))
        mx.eval(u,v,magnitude,delta)
        relative=(delta/magnitude).item()
        result=dict(mode=mode,referenceLoss=u.item(),packedLoss=v.item(),gradientRelativeL2=relative)
        limit=1e-4 if device=='cpu' else .08
        check(all(math.isfinite(x) for x in (u.item(),v.item(),relative)) and
              abs(u.item()-v.item())<=limit and relative<=limit, 'Unexpected difference. '+json.dumps(result))
        results.append(result)
    return dict(device=device,sha256=pins[0]['model.safetensors'],layers=count,targets=targets,
                matchingTensors=len(equal),checks=results)


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--base',type=Path,required=True)
    cli.add_argument('--device',choices=['gpu','cpu'],required=True)
    cli.add_argument('--targets',choices=generate.TARGETS,default='attn')
    cli.add_argument('--smaller',action='store_true',help='Exercise a shorter adapter with cached states.')
    options=cli.parse_args()
    print(json.dumps(compare(options.base,options.device,options.targets,options.smaller),indent=2))
