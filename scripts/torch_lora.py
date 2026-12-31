"""Offline LoRA training on PyTorch. Uses Spyrm's existing adapter format.
SPDX-License-Identifier: MIT
"""
import json
import math
import os
import random
import sys
import time
from pathlib import Path

from generate import (encode, batch, microbatches, digest, emit, inspect_base,
                      read_rows, write_json, parser, rate, FORMAT, TARGETS,
                      prediction_requests, prompt_limit)

os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1", HF_HUB_DISABLE_PROGRESS_BARS="1",
                  TOKENIZERS_PARALLELISM="false", TRANSFORMERS_OFFLINE="1")

def devices(torch):
    out = {}
    if torch.cuda.is_available():
        out["rocm" if torch.version.hip else "cuda"] = "cuda"
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        out["mps"] = "mps"
    if getattr(torch, "xpu", None) and torch.xpu.is_available():
        out["xpu"] = "xpu"
    out["cpu"] = "cpu"
    return out


def choose(choices, requested):
    if requested == "auto":
        requested = next(iter(choices))
    if requested not in choices:
        raise ValueError("Selected PyTorch device is unavailable.")
    return requested, choices[requested]


def check_config(config, layers):
    if not isinstance(config, dict) or set(config) != {"fine_tune_type","num_layers","lora_parameters"}:
        raise ValueError("Invalid adapter config.")
    params = config["lora_parameters"]
    if (config["fine_tune_type"] != "lora" or type(config["num_layers"]) != int or
            not 1 <= config["num_layers"] <= layers or not isinstance(params, dict) or
            set(params) != {"rank","scale","keys","dropout"} or params["dropout"] != 0 or
            type(params["rank"]) != int or not 1 <= params["rank"] <= 64 or
            type(params["scale"]) not in (int,float) or not 0 < params["scale"] <= 128 or
            params["keys"] not in [["self_attn."+k+"_proj" for k in keys] for keys in TARGETS.values()]):
        raise ValueError("Unsupported LoRA configuration.")
    return params


def load(a, torch, target):
    from transformers import AutoModelForCausalLM, AutoTokenizer
    hashes, metadata = inspect_base(a)
    dtype = torch.float32
    if target in ("cuda", "xpu"):
        dtype = torch.bfloat16 if getattr(getattr(torch,target),"is_bf16_supported",lambda:False)() else torch.float16
    tok = AutoTokenizer.from_pretrained(str(a.base), local_files_only=True, trust_remote_code=False)
    model = AutoModelForCausalLM.from_pretrained(str(a.base), local_files_only=True, use_safetensors=True,
              trust_remote_code=False, dtype=dtype, attn_implementation="sdpa")
    model.requires_grad_(False)
    model.to(target)
    return model, tok, hashes, metadata


def install(model, torch, config, folder=None):
    from safetensors.torch import load_file
    layers = model.model.layers
    params = check_config(config,len(layers))
    rank = params["rank"]
    weights = {}
    tensors = load_file(str(folder/"adapters.safetensors"),device="cpu") if folder else {}

    class Branch(torch.nn.Module):
        def __init__(self, base, path):
            super().__init__()
            self.base = base
            device = base.weight.device
            bound = base.in_features ** -0.5
            for name, value in [
                ("lora_a", torch.empty((base.in_features,rank)).uniform_(-bound,bound)),
                ("lora_b", torch.zeros((rank,base.out_features))),
            ]:
                key = path+"."+name
                if folder:
                    other = tensors.pop(key, None)
                    if (other is None or other.shape != value.shape or
                            other.dtype != torch.float32 or not torch.isfinite(other).all().item()):
                        raise ValueError("Invalid LoRA parameter.")
                    value = other
                param = torch.nn.Parameter(value.to(device))
                setattr(self,name,param)
                weights[key] = param

        def forward(self, x):
            z = (x.float() @ self.lora_a) @ self.lora_b
            return self.base(x) + (params["scale"] * z).to(x.dtype)

    for i in range(len(layers)-config["num_layers"],len(layers)):
        attn = layers[i].self_attn
        for path in params["keys"]:
            name = path.split(".")[-1]
            setattr(attn, name, Branch(getattr(attn,name), f"model.layers.{i}.{path}"))
    if tensors or not weights:
        raise ValueError("Unexpected adapter parameters.")
    return weights


def run(a, torch):
    from safetensors.torch import save_file
    start = time.monotonic()
    backend, target = choose(devices(torch), a.device)
    torch.set_num_threads(max(1,min(3,(os.cpu_count() or 2)//2)))
    torch.manual_seed(getattr(a,"seed",42))
    if a.command == "train":
        if a.resume:
            raise ValueError("Use --initial for a warm start with fresh optimizer state.")
        if not (1 <= a.epochs <= 100 and 1 <= a.batch <= 16 and 1 <= a.layers <= 30 and
                0 <= a.seed < 2**32 and 0 < a.lr <= .1 and 0 <= a.weight_decay <= 1 and a.warmup >= 0):
            raise ValueError("Invalid training options.")
    model, tok, hashes, previous = load(a, torch, target)
    bos = previous["bos"] if previous else a.bos
    if a.command == "train":
        config = dict(fine_tune_type="lora", num_layers=a.layers, lora_parameters=dict(
                       rank=a.rank, scale=a.scale, keys=["self_attn."+k+"_proj" for k in TARGETS[a.targets]], dropout=0.))
        if a.initial and (config != json.loads((a.initial/"adapter_config.json").read_text()) or bos != a.bos):
            raise ValueError("Warm start must use the same layout.")
        weights = install(model, torch, config, a.initial)
    elif a.adapter:
        install(model, torch, json.loads((a.adapter/"adapter_config.json").read_text()), a.adapter)
    model.eval()

    def memory():
        if target in ("cuda","xpu"):
            return getattr(torch,target).max_memory_allocated()
        return torch.mps.current_allocated_memory() if target == "mps" else 0

    def loss(part):
        ids, rows, pos, labels = [torch.tensor(x,device=target,dtype=torch.long) for x in batch(part)]
        hidden = model.model(input_ids=ids,use_cache=False).last_hidden_state[rows,pos,:]
        # Materialize logits only for the answer positions, including EOS.
        logits = model.get_output_embeddings()(hidden).float()
        return torch.nn.functional.cross_entropy(logits,labels,reduction="sum")

    if a.command == "assess":
        values=[]
        with torch.inference_mode():
            for row in read_rows(a.examples):
                pair=encode(row,tok,bos)
                values.append(dict(tokens=len(pair[1]),nll=loss([pair]).item()))
        emit("done",rows=values,loss=sum(v["nll"] for v in values)/sum(v["tokens"] for v in values),
             seconds=time.monotonic()-start,device=backend)
        return

    if a.command == "predict":
        if a.prefill or not 1 <= a.max_tokens <= 1024:
            raise ValueError("Use 1–1024 new tokens and one complete prompt.")

        def answer(prompts):
            clock = time.monotonic() if a.pipe else start
            if a.stream and len(prompts)!=1:
                raise ValueError("Stream one prompt at a time.")
            predictions, lengths=[],[]
            with torch.inference_mode():
                for idx,row in enumerate(prompts):
                    ids,_=encode(row,tok,bos,limit=prompt_limit(a))
                    source=torch.tensor([ids],device=target)
                    cache=None
                    tokens=[]
                    sampled=a.prose or idx in a.prose_row
                    report=0
                    if sampled:
                        torch.manual_seed(42)
                    for _ in range(a.max_tokens):
                        result=model(input_ids=source,cache=cache,use_cache=True,logits_to_keep=1)
                        cache=result.cache
                        logits=result.logits[0,-1].float()
                        if sampled:
                            if tokens:
                                counts=torch.bincount(torch.tensor(tokens[-128:]),minlength=logits.numel())
                                logits-=.25*counts.to(target,dtype=logits.dtype)
                            scores,indices=torch.topk(logits,24)
                            token=indices[torch.multinomial(torch.softmax(scores/.5,dim=0),1)].item()
                        else:
                            token=logits.argmax().item()
                        if token==tok.eos_token_id:
                            break
                        tokens.append(token)
                        source=torch.tensor([[token]],device=target)
                        if time.monotonic()-report>.1 and a.stream:
                            part=tok.decode(tokens,skip_special_tokens=True,clean_up_tokenization_spaces=False)
                            if not part.endswith("\ufffd"):
                                emit('partial',tokens=len(tokens),text=part)
                                report=time.monotonic()
                    predictions.append(tok.decode(tokens,skip_special_tokens=True,clean_up_tokenization_spaces=False))
                    lengths.append(len(tokens))
                    emit('decode',row=idx+1,total=len(prompts),tokens=len(tokens),limit=a.max_tokens)
            emit('done',predictions=predictions,tokens=lengths,trimmed=False,device=backend,
                 memory=memory(),seconds=time.monotonic()-clock)

        prediction_requests(a, answer)
        return

    seen=set()
    training,validation=[[encode(row,tok,bos) for row in read_rows(path,seen=seen)]
                         for path in (a.train,a.validation)]
    if {tuple(p) for p,_ in training}.intersection(tuple(p) for p,_ in validation):
        raise ValueError("Tokenized prompts overlap across splits.")
    a.out.mkdir(parents=True,exist_ok=False)
    write_json(a.out/"adapter_config.json",config)
    params=list(weights.values())
    train_tokens=sum(len(t) for _,t in training)
    val_tokens=sum(len(t) for _,t in validation)
    def batches(rows):
        for pos in range(0,len(rows),a.batch):
            yield rows[pos:pos+a.batch]
    @torch.no_grad()
    def evaluate():
        model.eval()
        return sum(loss(part).item() for b in batches(validation) for part in microbatches(b))/val_tokens
    optimizer=torch.optim.AdamW(params,lr=a.lr,weight_decay=a.weight_decay,foreach=False)
    checkpointed=max(len(p)+len(c) for p,c in training)>384 or os.getenv("SPYRM_LOW_MEMORY")=="1"
    if checkpointed:
        model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant":False})
    total=a.epochs*math.ceil(len(training)/a.batch)
    base=evaluate()
    count=sum(p.numel() for p in params)
    emit('start',device=backend,trainRows=len(training),validationRows=len(validation),trainTokens=train_tokens,
         validationTokens=val_tokens,baseLoss=base,parameters=count,totalSteps=total,checkpointed=checkpointed)
    step,best,reported=0,math.inf,0
    offset=previous["epoch"] if previous else 0
    for epoch in range(1,a.epochs+1):
        ordered=training.copy()
        random.Random(a.seed+offset+epoch).shuffle(ordered)
        model.train()
        nll=0.
        for b in batches(ordered):
            optimizer.param_groups[0]["lr"]=rate(a.lr,step,total,a.warmup,a.schedule)
            optimizer.zero_grad(set_to_none=True)
            tokens=sum(len(c) for _,c in b)
            for part in microbatches(b):
                amount=loss(part)
                nll+=amount.detach().item()
                (amount/tokens).backward()
            torch.nn.utils.clip_grad_norm_(params,1.,error_if_nonfinite=True,foreach=False)
            optimizer.step()
            step+=1
            if time.monotonic()-reported>.5:
                emit('step',epoch=epoch,total=a.epochs,step=step,totalSteps=total)
                reported=time.monotonic()
        value=evaluate()
        if not math.isfinite(nll+value):
            raise ValueError("Non-finite loss.")
        if value<best:
            best,best_epoch=value,offset+epoch
        if value==best and offset+epoch==best_epoch or (a.select=="last" and epoch==a.epochs):
            selected=dict(epoch=offset+epoch,loss=nll/train_tokens,validationLoss=value)
            save_file({k:v.detach().cpu().contiguous() for k,v in weights.items()},str(a.out/"adapters.safetensors"))
            write_json(a.out/"generative.json",dict(format=FORMAT,base=hashes,seed=a.seed,bos=bos,
                       weights=digest(a.out/"adapters.safetensors"),config=digest(a.out/"adapter_config.json"),
                       **({"parent":previous["weights"]} if previous else {}),**selected))
        emit("progress",epoch=epoch,total=a.epochs,loss=nll/train_tokens,validationLoss=value,
             validationTokens=val_tokens,bestEpoch=best_epoch,step=step,memory=memory())
    emit("done",**selected,bestEpoch=best_epoch,baseLoss=base,trainRows=len(training),parameters=count,
         validationRows=len(validation),steps=step,trainTokens=train_tokens,validationTokens=val_tokens,
         device=backend,memory=memory(),seconds=time.monotonic()-start)


if __name__=="__main__":
    os.umask(0o077)
    try:
        import torch
        import transformers
        import safetensors.torch
        if sys.argv[1:]==["--devices"]:
            emit("devices",devices=list(devices(torch)),version=torch.__version__,transformers=transformers.__version__)
        else:
            run(parser(mlx=False).parse_args(),torch)
    except Exception as exc:
        emit("error",error=str(exc))
        if os.getenv("SPYRM_TORCH_DEBUG")=="1":
            raise
        sys.exit(1)
