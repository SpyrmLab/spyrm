# How long does adapter training take?

We ran Spyrm 0.27.0 and 0.28.0 sequentially on the same Apple M6, rotating the execution order across tasks and seeds. These are fresh measurements on December 30, 2026. They can differ from the earlier 0.27 study. The figures measure elapsed training time from starting the command through validation and writing its output. Generation of test replies is timed separately from training.

| Device | Task | 0.27 median | 0.28 median | Time saved | Exact in both |
| --- | --- | ---: | ---: | ---: | ---: |
| MLX CPU | Tickets | 10.427 s | 6.574 s | 37.0% | 53/72 |
| MLX CPU | Travel | 11.517 s | 8.426 s | 26.8% | 54/72 |
| MLX CPU | Notices | 12.469 s | 7.251 s | 41.8% | 72/72 |
| MLX Metal | Tickets | 6.188 s | 2.727 s | 55.9% | 52/72 |
| MLX Metal | Travel | 9.132 s | 2.743 s | 70.0% | 55/72 |
| MLX Metal | Notices | 6.244 s | 2.556 s | 59.1% | 72/72 |

Each median uses three runs, with seeds 42, 91 and 137. Every task has 48 training examples, 12 validation examples and 24 held-out prompts. Each training uses 48 updates, batch size four, rank eight on all 30 attention layers, and the same SmolLM2-135M-Instruct weights. Time saved is the difference divided by the earlier median. The 216 CPU replies match exactly across versions. On Metal two incorrect ticket predictions changed text and the exact-match count stayed the same.

The full experiment has 54 completed training commands. The 36 above compare releases. The other 18 add the [Pythia CPU](short-answers.md) and [PyTorch MPS](accelerators.md#measured-metal-results) comparisons. The Pythia Metal attempts failed before a training update and have no score. Three seeds and one machine leave substantial uncertainty. Background load, model size, memory pressure and sequence length all affect timing.

## What changed

The [MLX training code](../scripts/fast_mlx.py) recognizes two exact model and tokenizer combinations. It packs the frozen attention projections and the paired feed-forward projections once. It computes the last feed-forward block and vocabulary projection only for positions needed by the loss. CPU batches use their actual width. When training only upper layers over multiple epochs, up to 96 MiB of frozen activations can be reused by complete input token sequence. An entry comes from layers strictly below every trainable weight. The benchmark above adapts **all** layers, so it does not benefit from this cache.

The standard MLX path remains available with `SPYRM_MLX_REFERENCE=1`. Low-memory runs, examples with padded width above 512 tokens and other compatible checkpoint digests use the reference implementation automatically. Generation, GGUF inference and PyTorch training keep their existing paths. Both training paths export ordinary compatible LoRA weights.

## Verify

Rescore the saved [CPU](../public/cpu-check.json), [Metal](../public/gpu-check.json) and [previous release](../public/previous-check.json) predictions without weights.

```sh
python3 -B scripts/cpu_check.py
python3 -B scripts/gpu_check.py
python3 -B scripts/training_delta.py
```

For a numerical check in the [MLX environment](mlx.md), use the actual model paths. This loads both implementations. Run one model and device at a time, with room for both copies of the model.

```sh
for base in runtime/smollm runtime/qwen2.5
do
  for device in cpu gpu
  do
    python -B scripts/verify_mlx.py --base "$base" --device "$device"
    python -B scripts/verify_mlx.py --base "$base" --device "$device" --smaller --targets qv
  done
done
```

All eight local checks matched every initial adapter tensor. The largest relative L2 difference in gradients over the two test states was below 0.000007 on CPU and 0.019 on Metal. Different reduction orders in lower precision can change predictions. These two examples exercise both initial and nonzero adapters. They cannot establish numerical equivalence on every input.

For a timed replay use the commands in [Short answers](short-answers.md#reproduce) and [Metal results](accelerators.md#measured-metal-results) with shared bases, separate fresh workspaces and the three seeds. For a historical control use 0.27.0 itself and put its `spyrm` task directories in `previous-cpu` and `previous-gpu`. The optional path argument to `scripts/training_delta.py` reads that control folder against the bundled current measurements. For your own timings, save all raw records and compare medians from the same host session.
