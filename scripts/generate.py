"""Train and run a local SmolLM2 or Qwen2.5 adapter. SPDX-License-Identifier: MIT"""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import random
import sys
import time
import unicodedata

os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", TOKENIZERS_PARALLELISM="false")
TARGETS = {"qv": ["q", "v"], "attn": ["q", "k", "v", "o"]}
# The PyTorch loader and published exports still use attention targets only.
MLX_TARGETS = {**TARGETS, "all": TARGETS["attn"] + ["gate", "down", "up"]}
FORMAT = "spyrm-generative-1"
ROW_TOKENS = 1024
DECODE_TOKENS = 1024
LOW_MEMORY = os.environ.get("SPYRM_LOW_MEMORY") == "1"
PADDED_BUDGET = 224 if LOW_MEMORY else 1024


def emit(kind, **fields):
    print(json.dumps(dict(kind=kind, **fields), allow_nan=False), flush=True)


def unique(pairs):
    if len(set(k for k, _ in pairs)) != len(pairs):
        raise ValueError("Duplicate JSON field.")
    return dict(pairs)


def read_rows(path, inference=False, seen=None):
    rows = []
    seen = set() if seen is None else seen
    fields = {"prompt"} if inference else {"prompt", "completion"}
    if not path.is_file() or path.stat().st_size > 4_000_000:
        raise ValueError("Use a local JSONL file of up to 4 MB.")
    with path.open(encoding="utf8") as source:
        for i, line in enumerate(source, 1):
            if i > 4096:
                raise ValueError("Use at most 4096 rows per file.")
            obj = json.loads(line, object_pairs_hook=unique)
            if (not isinstance(obj, dict) or set(obj) != fields or
                    any(not isinstance(v, str) or not v.strip() or len(v) > 4096 for v in obj.values())):
                raise ValueError(f"Check required text fields on line {i}.")
            prompt = obj["prompt"]
            key = " ".join(unicodedata.normalize("NFKC", prompt).casefold().split())
            # No normalization of field contents. Reject unpaired surrogates
            # before they reach the tokenizer or a UTF-8 output stream.
            if any(unicodedata.category(c) == "Cs" for value in obj.values() for c in value):
                raise ValueError(f"Invalid Unicode on line {i}.")
            if not inference and key in seen:
                raise ValueError(f"Duplicate prompt within or across splits on line {i}.")
            seen.add(key)
            rows.append(obj)
    if not rows:
        raise ValueError("Empty dataset.")
    return rows


def encode(row, tokenizer, bos=False, *, limit=ROW_TOKENS):
    prefix = tokenizer.encode(row["prompt"], add_special_tokens=False)
    suffix = tokenizer.encode(row["completion"], add_special_tokens=False) if "completion" in row else []
    if not prefix or ("completion" in row and not suffix):
        raise ValueError("Every supplied field must produce tokens.")
    eos = tokenizer.eos_token_id
    if eos in suffix:
        raise ValueError("Do not include the end token in completions.")
    if bos:
        if tokenizer.bos_token_id is None:
            raise ValueError("The selected model has no BOS token.")
        prefix = [tokenizer.bos_token_id] + prefix
    if len(prefix) + len(suffix) + bool(suffix) > limit:
        raise ValueError(f"Each example must fit in {limit} tokens including the end token.")
    return prefix, suffix + [eos] if suffix else []


def width_for(row):
    return max(16, math.ceil((len(row[0]) + len(row[1]) - 1) / 8) * 8)


def microbatches(rows):
    # Preserve the requested optimizer batch, splitting only computation.
    # Keep examples whole so long answers retain their full causal prefix.
    start, width = 0, 0
    for i, row in enumerate(rows):
        size = width_for(row)
        if i > start and (i - start + 1) * max(width, size) > PADDED_BUDGET:
            yield rows[start:i]
            start, width = i, 0
        width = max(width, size)
    if start < len(rows):
        yield rows[start:]


def batch(rows, *, compact=False):
    # The hidden state at the last prompt token predicts the first answer.
    # Right padding comes later in causal attention and is never scored.
    # Metal's short vector path cannot backpropagate through attention.
    width = max(len(p) + len(a) - 1 for p, a in rows) if compact else max(map(width_for, rows))
    inputs, targets, batch_ids, positions = [], [], [], []
    for i, (prompt, answer) in enumerate(rows):
        source = prompt + answer[:-1]
        inputs.append(source + [0] * (width - len(source)))
        targets.extend(answer)
        batch_ids.extend([i] * len(answer))
        positions.extend(range(len(prompt) - 1, len(source)))
    return inputs, batch_ids, positions, targets


def training_order(rows, seed, order="shuffle"):
    """Shuffle evenly across the first varying answer token, without replacement."""
    rng = random.Random(seed)
    if order == "shuffle":
        result = rows.copy()
        rng.shuffle(result)
        return result
    if order != "balanced":
        raise ValueError("Unknown training order.")
    # Encoded answers include EOS. Identical answers have no branching token.
    index = next((i for i, col in enumerate(zip(*(a for _, a in rows)))
                  if len(set(col)) > 1), None)
    if index is None:
        return training_order(rows, seed)
    groups = {}
    for row in rows:
        groups.setdefault(row[1][index], []).append(row)
    # Evenly space each group over the whole epoch. Randomize ties and
    # within-group order. No duplicate rows, discarded tails or class weights.
    ranked = []
    for group in groups.values():
        rng.shuffle(group)
        for i, row in enumerate(group):
            ranked.append(((i + rng.random()) / len(group), row))
    ranked.sort(key=lambda item: item[0])
    return [row for _, row in ranked]


def rate(peak, step, total, warmup, schedule):
    if step < warmup:
        return peak * (step + 1) / warmup
    if schedule == "constant":
        return peak
    fraction = (step - warmup) / max(1, total - warmup)
    return peak * (0.55 + 0.45 * math.cos(math.pi * fraction))


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def write_json(path, value):
    path.write_text(json.dumps(value, indent=2, allow_nan=False) + "\n", encoding="utf8")


def inspect_base(args):
    """Bind adapters to all four inputs before a backend loads their tensors."""
    base = args.base.resolve()
    files = ["config.json", "model.safetensors", "tokenizer.json", "tokenizer_config.json"]
    if not all((base / file).is_file() for file in files):
        raise ValueError("Use a complete local SmolLM2-135M-Instruct or Qwen2.5-0.5B-Instruct folder.")
    config = json.loads((base / "config.json").read_text())
    layout = (config.get("model_type"), config.get("num_hidden_layers"), config.get("hidden_size"))
    if layout not in [("llama", 30, 576), ("qwen2", 24, 896)] or not config.get("tie_word_embeddings"):
        raise ValueError("Expected the tied-embedding SmolLM2-135M or Qwen2.5-0.5B model.")
    if args.command == "train" and args.layers > layout[1]:
        raise ValueError("Too many adapter layers for this model.")
    if config.get("max_position_embeddings", 0) < (prompt_limit(args) + 768 if getattr(args, "pipe", False) else ROW_TOKENS + DECODE_TOKENS):
        raise ValueError("Insufficient model context for long generation.")
    hashes = {file: digest(base / file) for file in files}
    adapter = (args.resume or args.initial) if args.command == "train" else args.adapter
    info = None
    if adapter:
        info = json.loads((adapter / "generative.json").read_text())
        if (info.get("format") != FORMAT or info.get("base") != hashes or
                info.get("weights") != digest(adapter / "adapters.safetensors") or
                info.get("config") != digest(adapter / "adapter_config.json")):
            raise ValueError("Adapter or base does not match recorded files.")
    return hashes, info


def load_base(args, checked=None):
    from mlx_lm import load
    hashes, info = checked or inspect_base(args)
    model, tokenizer = load(str(args.base.resolve()), trust_remote_code=False)
    if args.device == "cpu":
        import mlx.core as mx
        model.set_dtype(mx.float32)
    return model, tokenizer, hashes, info


def projection_names(target):
    return [("self_attn." if name in TARGETS["attn"] else "mlp.") + name + "_proj"
            for name in MLX_TARGETS[target]]


def train(a, started):
    import mlx.core as mx
    import mlx.nn as nn
    import mlx.optimizers as optim
    from mlx.utils import tree_flatten, tree_unflatten, tree_map
    import fast_mlx
    if not (1 <= a.epochs <= 100 and 1 <= a.batch <= 16 and 1 <= a.rank <= 64 and
            1 <= a.layers <= 30 and 0 <= a.seed < 2**32 and 0 < a.scale <= 128 and
            0 < a.lr <= .1 and 0 <= a.weight_decay <= 1 and a.warmup >= 0):
        raise ValueError("Invalid training options.")
    seen = set()
    train_rows = read_rows(a.train, seen=seen)
    val_rows = read_rows(a.validation, seen=seen)
    mx.random.seed(a.seed)
    base, previous = inspect_base(a)
    fast = not LOW_MEMORY and os.getenv('SPYRM_MLX_REFERENCE') != '1' and fast_mlx.supports(base)
    if fast:
        tokenizer = fast_mlx.Tokenizer(a.base)
        training = [encode(r, tokenizer, a.bos) for r in train_rows]
        validation = [encode(r, tokenizer, a.bos) for r in val_rows]
        fast = all(width_for(r) <= 512 for r in training + validation)
    if fast:
        model = fast_mlx.decoder(a, MLX_TARGETS[a.targets], cache_bytes=(96 << 20) if a.epochs > 1 else 0)
    else:
        from mlx_lm.tuner.utils import linear_to_lora_layers
        model, tokenizer, _, _ = load_base(a, (base, previous))
        training = [encode(r, tokenizer, a.bos) for r in train_rows]
        validation = [encode(r, tokenizer, a.bos) for r in val_rows]
    if set(tuple(p) for p, _ in training).intersection(tuple(p) for p, _ in validation):
        raise ValueError("Tokenized prompts overlap across splits.")
    names = projection_names(a.targets)
    config = dict(fine_tune_type="lora", num_layers=a.layers,
                  lora_parameters=dict(rank=a.rank, scale=a.scale, dropout=0., keys=names))
    if not fast:
        model.freeze()
        linear_to_lora_layers(model, a.layers, config["lora_parameters"])
    optimizer = optim.AdamW(learning_rate=a.lr, weight_decay=a.weight_decay, bias_correction=True)
    split = {"train": digest(a.train), "validation": digest(a.validation)}
    offset = 0
    if a.initial:
        # Warm-start a different batch from a selected adapter. Validation
        # is measured from those weights. AdamW and the step counter are new.
        if previous["bos"] != a.bos or config != json.loads((a.initial / "adapter_config.json").read_text()):
            raise ValueError("The initial adapter must use the same rank, layers and target projections.")
        expected = dict(tree_flatten(model.trainable_parameters()))
        tensors = mx.load(str(a.initial / "adapters.safetensors"))
        if set(tensors) != set(expected) or any(w.shape != expected[k].shape or w.dtype != expected[k].dtype
                                                for k, w in tensors.items()):
            raise ValueError("Invalid initial adapter tensors.")
        if not mx.all(mx.stack([mx.all(mx.isfinite(w)) for w in tensors.values()])).item():
            raise ValueError("Non-finite initial weights.")
        model.load_weights(list(tensors.items()), strict=False)
        del expected, tensors
    elif previous:
        if (previous["bos"] != a.bos or previous["seed"] != a.seed or
                config != json.loads((a.resume / "adapter_config.json").read_text()) or
                previous.get("order", "shuffle") != a.order or
                split != json.loads((a.resume / "state" / "data.json").read_text())):
            raise ValueError("Resume requires the same model options, seed and splits.")
        model.load_weights(str(a.resume / "adapters.safetensors"), strict=False)
        optimizer.state = tree_unflatten(mx.load(str(a.resume / "state" / "optimizer.safetensors")))
        offset = previous["epoch"]
    params = dict(tree_flatten(model.trainable_parameters()))
    if len(params) != 2 * a.layers * len(names) or any(not k.endswith((".lora_a", ".lora_b")) for k in params):
        raise ValueError("Unexpected trainable parameters.")
    parameters = sum(t.size for t in params.values())
    a.out.mkdir(parents=True, exist_ok=False)
    private = a.out / "state"
    private.mkdir()
    write_json(private / "data.json", split)
    write_json(a.out / "adapter_config.json", config)

    def loss_fn(net, inputs, row, pos, targets):
        if fast:
            logits = net(inputs, row, pos).astype(mx.float32)
        else:
            hidden = net.model(inputs)[row, pos, :]
            logits = net.model.embed_tokens.as_linear(hidden).astype(mx.float32)
        return nn.losses.cross_entropy(logits, targets).mean()

    checkpointed = LOW_MEMORY or any(width_for(r) > 512 for r in training)
    if checkpointed:
        from mlx_lm.tuner.trainer import grad_checkpoint
        grad_checkpoint(model.model.layers[0])
    gradient = nn.value_and_grad(model, loss_fn)

    def batches(rows):
        for i in range(0, len(rows), a.batch):
            yield rows[i:i+a.batch]

    def arrays(part):
        data = tuple(mx.array(col) for col in batch(part, compact=fast and a.device == 'cpu'))
        return (model.inputs(data[0], part), *data[1:]) if fast else data

    def update(rows):
        # Each loss is a mean over answer tokens including EOS. Accumulate
        # by target count before clipping once and advancing AdamW once.
        tokens = sum(len(answer) for _, answer in rows)
        accumulated, summed_loss = None, 0.
        for part in microbatches(rows):
            b = arrays(part)
            loss, grads = gradient(model, *b)
            if b[-1].size == tokens:
                accumulated = grads
            else:
                fraction = b[-1].size / tokens
                if accumulated is None:
                    accumulated = tree_map(lambda x: x.astype(mx.float32) * fraction, grads)
                else:
                    accumulated = tree_map(lambda x, y: x + y.astype(mx.float32) * fraction, accumulated, grads)
                # Materialize the running sum before building the next graph.
                mx.eval(accumulated, loss)
            summed_loss = summed_loss + loss * b[-1].size
        grads, norm = optim.clip_grad_norm(accumulated, 1.)
        mx.eval(summed_loss, norm, grads)
        summed_loss = summed_loss.item()
        if not math.isfinite(summed_loss) or not math.isfinite(norm.item()):
            raise ValueError("Non-finite training step.")
        optimizer.update(model, grads)
        mx.eval(model.trainable_parameters(), optimizer.state)
        return summed_loss

    def evaluate():
        model.eval()
        total = 0.
        for rows in batches(validation):
            for part in microbatches(rows):
                b = arrays(part)
                total += loss_fn(model, *b).item() * b[-1].size
        avg = total / val_tokens
        if not math.isfinite(avg):
            raise ValueError("Non-finite validation loss.")
        return avg

    train_tokens = sum(len(c) for _, c in training)
    val_tokens = sum(len(c) for _, c in validation)
    total_steps = a.epochs * math.ceil(len(training) / a.batch)
    base_loss = evaluate()
    emit("start", trainRows=len(training), validationRows=len(validation), trainTokens=train_tokens,
         validationTokens=val_tokens, baseLoss=base_loss, parameters=parameters, totalSteps=total_steps,
         checkpointed=checkpointed, paddedBudget=PADDED_BUDGET, engine="packed" if fast else "mlx-lm")
    best, selected, step = math.inf, None, 0
    for epoch in range(1, a.epochs + 1):
        model.train()
        ordered = training_order(training, a.seed + offset + epoch, a.order)
        total = 0.
        reported = time.monotonic()
        for rows in batches(ordered):
            optimizer.learning_rate = rate(a.lr, step, total_steps, a.warmup, a.schedule)
            total += update(rows)
            step += 1
            if time.monotonic() - reported >= 1.:
                emit("step", epoch=epoch, total=a.epochs, step=step, totalSteps=total_steps)
                reported = time.monotonic()
        value = evaluate()
        if value < best:
            best, best_epoch = value, offset + epoch
        if best_epoch == offset + epoch or (a.select == "last" and epoch == a.epochs):
            selected = dict(epoch=offset+epoch, loss=total/train_tokens, validationLoss=value)
            mx.save_safetensors(str(a.out / "adapters.safetensors"), dict(tree_flatten(model.trainable_parameters())))
            mx.save_safetensors(str(private / "optimizer.safetensors"), dict(tree_flatten(optimizer.state)))
            write_json(a.out / "generative.json", dict(format=FORMAT, base=base, seed=a.seed, bos=a.bos,
                       **({"order": a.order} if a.order != "shuffle" else {}),
                       weights=digest(a.out / "adapters.safetensors"), config=digest(a.out / "adapter_config.json"),
                       **({"parent": previous["weights"]} if a.initial else {}), **selected))
        emit("progress", epoch=epoch, total=a.epochs, loss=total/train_tokens, validationLoss=value,
             validationTokens=val_tokens, bestEpoch=best_epoch, step=step, memory=mx.get_peak_memory())
    emit("done", **selected, bestEpoch=best_epoch, baseLoss=base_loss, trainRows=len(training),
         validationRows=len(validation), parameters=parameters, steps=step, trainTokens=train_tokens,
         validationTokens=val_tokens, memory=mx.get_peak_memory(), seconds=time.monotonic()-started)


def assess(a, started):
    """Score a separate list of answers with frozen weights. No updates or sampling."""
    import mlx.core as mx
    import mlx.nn as nn
    from mlx_lm.tuner.utils import load_adapters
    rows = read_rows(a.examples)
    model, tokenizer, _, info = load_base(a)
    if a.adapter:
        load_adapters(model, str(a.adapter))
    model.eval()
    values = []
    for row in rows:
        encoded = encode(row, tokenizer, info["bos"] if info else a.bos)
        inputs, r, pos, targets = map(mx.array, batch([encoded]))
        hidden = model.model(inputs)[r, pos, :]
        logits = model.model.embed_tokens.as_linear(hidden).astype(mx.float32)
        nll = nn.losses.cross_entropy(logits, targets).sum().item()
        if not math.isfinite(nll):
            raise ValueError("Non-finite answer loss.")
        values.append(dict(tokens=targets.size, nll=nll))
    emit("done", rows=values, loss=sum(v["nll"] for v in values)/sum(v["tokens"] for v in values),
         seconds=time.monotonic()-started)


class PhraseHistory:
    """Remember which tokens followed each eight-token passage of this draft."""

    def __init__(self, prior=()):
        self.recent = ()
        self.followed_by = {}
        for token in prior:
            self.observe(token)

    def observe(self, token):
        if len(self.recent) == 8:
            self.followed_by.setdefault(self.recent, set()).add(token)
        self.recent = (*self.recent[-7:], token)
        return self.followed_by.get(self.recent, ())


def prose_processor(prior=(), long_form=False):
    """Discourage local loops in generated prose without penalizing the prompt."""
    from mlx_lm.sample_utils import make_frequency_penalty
    penalize = make_frequency_penalty(.42, context_size=96)
    prefix = None
    history = PhraseHistory(prior) if long_form else None

    def process(ids, logits):
        nonlocal prefix
        if prefix is None:
            # Prefilling can consume part or all but one of the input tokens.
            prefix = len(ids)
        generated = ids[prefix:]
        adjusted = penalize(generated, logits)
        if history is not None:
            # MLX processes one new token at a time after prompt prefill.
            # Keep a soft penalty so intentional refrains are still possible.
            repeats = (history.observe(generated[-1].item()) if len(generated)
                       else history.followed_by.get(history.recent, ()))
            if repeats:
                import mlx.core as mx
                adjusted = adjusted.at[:, mx.array(sorted(repeats))].subtract(8.)
        return adjusted
    return process


def prompt_limit(a):
    # Only private pipe inference gets the larger context. The padded
    # training budget, CLI batch limits and low-memory mode stay fixed.
    return 2048 if a.pipe and not LOW_MEMORY else ROW_TOKENS


def prediction_requests(a, answer, source=None):
    if not a.pipe:
        return answer(read_rows(a.prompts, inference=True))
    if not a.stream or a.prefill or a.prose or a.prose_row:
        raise ValueError("Use streaming, greedy, single-prompt inference for the chat pipe.")
    source = source if source is not None else sys.stdin.buffer
    while True:
        # One bounded UTF-8 line per turn. Neither executable paths nor
        # attachments, device names or sampling controls come from this pipe.
        line = source.readline(32769)
        if not line:
            return
        if len(line) > 32768 or not line.endswith(b"\n"):
            raise ValueError("Malformed chat request.")
        data = json.loads(line.decode("utf-8"), object_pairs_hook=unique)
        if (not isinstance(data, dict) or set(data) != {"prompt", "limit"} or
                type(data["limit"]) is not int or data["limit"] not in (128, 256, 512, 768) or
                not isinstance(data["prompt"], str) or not data["prompt"].strip() or
                len(data["prompt"]) > 4096 or "\x00" in data["prompt"] or
                any(unicodedata.category(c) == "Cs" for c in data["prompt"])):
            raise ValueError("Invalid chat request.")
        a.max_tokens = data["limit"]
        answer([{"prompt": data["prompt"]}])
        del line, data


class ClosedLabels:
    """Prefix tree over a small set of exact tokenized completions."""
    def __init__(self, path, tokenizer, limit):
        if not path.is_file() or path.stat().st_size > 32768:
            raise ValueError("Expected a small JSON array of labels.")
        labels = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(labels, list) or not 2 <= len(labels) <= 32:
            raise ValueError("Provide 2 to 32 possible labels.")
        self.eos = tokenizer.eos_token_id
        forbidden = set(tokenizer.all_special_ids) | {self.eos}
        self.branches = {}
        self.labels = set()
        seen = set()
        for label in labels:
            if (not isinstance(label, str) or len(label) > 80 or not label.strip()
                    or any(unicodedata.category(c).startswith("C") or c in "\u2028\u2029" for c in label)
                    or any(marker in label.lower() for marker in ("<|", "|>", "<s>", "</s>"))):
                raise ValueError("Use short plain-text labels.")
            key = unicodedata.normalize("NFKC", label).strip().casefold()
            if key in seen:
                raise ValueError("Keep labels distinct.")
            seen.add(key)
            ids = tuple(tokenizer.encode(label, add_special_tokens=False))
            if not ids or len(ids) > limit or forbidden.intersection(ids):
                raise ValueError("Use labels without special tokens that fit the generation limit.")
            if tokenizer.decode(list(ids), skip_special_tokens=False, clean_up_tokenization_spaces=False) != label:
                raise ValueError("A label does not round-trip through this tokenizer.")
            self.labels.add(label)
            for i, token in enumerate((*ids, self.eos)):
                self.branches.setdefault(ids[:i], set()).add(token)

    def next_tokens(self, suffix):
        # mlx-lm may compute one speculative step beyond EOS before yielding it.
        if suffix and suffix[-1] == self.eos:
            return [self.eos]
        if suffix not in self.branches:
            raise ValueError("Invalid label prefix.")
        return sorted(self.branches[suffix])

    def processor(self, offset):
        import mlx.core as mx

        def constrain(tokens, logits):
            allowed = self.next_tokens(tuple(tokens[offset:].tolist()))
            indices = mx.array(allowed)
            masked = mx.full_like(logits, -math.inf)
            masked[:, indices] = logits[:, indices]
            return masked

        return constrain


def predict(a, started):
    import mlx.core as mx
    from mlx_lm.generate import generate_step
    from mlx_lm.tuner.utils import load_adapters
    if not 1 <= a.max_tokens <= DECODE_TOKENS:
        raise ValueError(f"Use a generation limit of 1–{DECODE_TOKENS} tokens.")
    prose_rows = set(getattr(a, "prose_row", []))
    if a.labels and (a.prose or prose_rows or a.prefill or a.pipe or a.stream):
        raise ValueError("Use label constraints with plain, non-streaming greedy prediction.")
    model, tokenizer, _, info = load_base(a)
    if a.adapter:
        load_adapters(model, str(a.adapter))
    model.eval()
    labels = ClosedLabels(a.labels, tokenizer, a.max_tokens) if a.labels else None

    def answer(rows):
        clock = time.monotonic() if a.pipe else started
        if any(i < 0 or i >= len(rows) for i in prose_rows):
            raise ValueError("Writing row outside the batch.")
        if a.stream and len(rows) != 1:
            raise ValueError("Stream one prompt at a time.")
        continuation = ""
        if a.prefill:
            if len(rows) != 1 or not a.prefill.is_file() or a.prefill.stat().st_size > 131072:
                raise ValueError("Use one prompt and a short, local draft.")
            continuation = a.prefill.read_text(encoding="utf8")
            if not continuation.strip() or "<|" in continuation or "|>" in continuation:
                raise ValueError("Invalid draft prefix.")
        results, counts = [], []
        trimmed = False
        last_partial = 0.
        reported = time.monotonic()
        for index, row in enumerate(rows):
            ids, _ = encode(row, tokenizer, info["bos"] if info else a.bos, limit=prompt_limit(a))
            prev = []
            if continuation:
                # Keep the instruction intact. Carry over the latest complete
                # token sequence, within the bounded prefill and context budgets.
                prev = tokenizer.encode(continuation, add_special_tokens=False)
                room = min(1536 if LOW_MEMORY else 3072, model.args.max_position_embeddings - a.max_tokens) - len(ids)
                if room < 32:
                    raise ValueError("Shorten the instruction to leave space for continuation.")
                ids = ids + prev[-room:]
                trimmed = len(prev) > room
            output = []
            prose = a.prose or index in prose_rows
            processors = [prose_processor(prev[-2048:], bool(prev) or a.max_tokens > 192)] if prose else None
            if labels:
                processors = [labels.processor(len(ids))]
            sampler = None
            if prose:
                from mlx_lm.sample_utils import make_sampler
                # Reset for each prompt. The base and the trial use the same
                # draw sequence, independent of list order or prior generations.
                mx.random.seed(42)
                sampler = make_sampler(temp=.5, min_p=.06, top_k=24)
            for token, _ in generate_step(mx.array(ids), model, stream=mx.default_stream(mx.default_device()),
                                          max_tokens=a.max_tokens, logits_processors=processors, sampler=sampler):
                if token == tokenizer.eos_token_id:
                    break
                output.append(token)
                if a.stream and time.monotonic() - last_partial >= .08:
                    text = tokenizer.decode(output, skip_special_tokens=False, clean_up_tokenization_spaces=False)
                    if not text.endswith("\ufffd"):
                        emit("partial", tokens=len(output), text=text)
                        last_partial = time.monotonic()
                if time.monotonic() - reported >= 1.:
                    emit("decode", row=index + 1, total=len(rows), tokens=len(output), limit=a.max_tokens)
                    reported = time.monotonic()
            counts.append(len(output))
            text = tokenizer.decode(output, skip_special_tokens=False, clean_up_tokenization_spaces=False)
            if labels and text not in labels.labels:
                raise ValueError("Decoder did not return a complete label.")
            results.append(text)
        emit("done", predictions=results, tokens=counts, trimmed=trimmed, memory=mx.get_peak_memory(), seconds=time.monotonic()-clock)

    prediction_requests(a, answer)


def parser(*, mlx=True):
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest="command", required=True)
    fit = commands.add_parser("train")
    infer = commands.add_parser("predict")
    audit = commands.add_parser("assess")
    audit.add_argument("--examples", type=Path, required=True)
    audit.add_argument("--adapter", type=Path)
    for p in (fit, infer, audit):
        p.add_argument("--base", type=Path, required=True)
        p.add_argument("--bos", action="store_true")
        p.add_argument("--device", choices=("cpu", "gpu", "auto", "mps", "cuda", "rocm", "xpu"),
                       default="cpu" if sys.platform.startswith("linux") else "gpu")
    for name in ("train", "validation", "out"):
        fit.add_argument("--"+name, type=Path, required=True)
    origin = fit.add_mutually_exclusive_group()
    origin.add_argument("--resume", type=Path)
    origin.add_argument("--initial", type=Path, help="Start fresh optimization from verified adapter weights.")
    for key, default in dict(epochs=3, batch=4, layers=8, rank=8, seed=42, warmup=0).items():
        fit.add_argument("--"+key, type=int, default=default)
    fit.add_argument("--lr", type=float, default=.0006)
    fit.add_argument("--weight-decay", type=float, default=0.)
    fit.add_argument("--scale", type=float, default=2.)
    fit.add_argument("--schedule", choices=("cosine", "constant"), default="constant")
    fit.add_argument("--targets", choices=MLX_TARGETS if mlx else TARGETS, default="qv",
                     help="all also trains the MLP in private MLX experiments." if mlx else None)
    if mlx:
        fit.add_argument("--order", choices=("shuffle", "balanced"), default="shuffle",
                         help="Spread different answer prefixes across each epoch without resampling.")
    fit.add_argument("--select", choices=("best", "last"), default="best")
    infer.add_argument("--adapter", type=Path)
    if mlx:
        infer.add_argument("--labels", type=Path, help="Force one of 2–32 exact JSON string choices. Omit for open-ended input.")
    infer.add_argument("--stream", action="store_true")
    infer.add_argument("--prefill", type=Path, help="Append generated assistant text to a single prompt.")
    infer.add_argument("--prose-row", type=int, action="append", default=[],
                       help="Use the writing sampler on this zero-based input row only. Repeat for mixed evaluations.")
    infer.add_argument("--prose", action="store_true", help="Use an output-only repetition penalty for writing.")
    source = infer.add_mutually_exclusive_group(required=True)
    source.add_argument("--prompts", type=Path)
    source.add_argument("--pipe", action="store_true", help="Read independent chat turns from the private parent process.")
    infer.add_argument("--max-tokens", type=int, default=32)
    return cli


if __name__ == "__main__":
    os.umask(0o077)
    args = parser().parse_args()
    try:
        if args.device not in ("cpu", "gpu"):
            raise ValueError("For PyTorch devices, use scripts/torch_lora.py.")
        if args.device == "cpu" and sys.platform.startswith("linux") and os.getenv("SPYRM_CPU_BLAS") == "openblas":
            # On Debian x86-64, select the host's threaded CBLAS for this
            # Python process before importing MLX. No system changes.
            import ctypes
            ctypes.CDLL("/usr/lib/x86_64-linux-gnu/libopenblas.so.0", mode=ctypes.RTLD_GLOBAL)
        import mlx.core as mx
        mx.set_default_device(mx.cpu if args.device == "cpu" else mx.gpu)
        # Variable sequence lengths otherwise retain many large, free logits
        # buffers across steps. Leave memory for the browser and the desktop.
        mx.set_cache_limit((64 if sys.platform.startswith("linux") else 256) * 1024**2)
        {"train": train, "predict": predict, "assess": assess}[args.command](args, time.monotonic())
    except (ImportError, ValueError, OSError, RuntimeError, KeyError) as exc:
        emit("error", error=str(exc))
        sys.exit(1)
