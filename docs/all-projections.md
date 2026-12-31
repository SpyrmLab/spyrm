# What happens when all three runtimes train seven projections?

December 31, 2026 · [Original three-way results](three-way.md) · [Supplementary predictions](all-projections.json) · [Reproduce](#reproduce)

Spyrm improved from **179 to 197 exact answers** on the same 72 English prompts repeated across three seeds. It gained six ticket answers and twelve travel labels. Langrad retained the highest total. These are small public regression checks.

| CPU training recipe | Tickets | Travel | Notices | Total |
| --- | ---: | ---: | ---: | ---: |
| Spyrm · cosine | 59/72 | 66/72 | 72/72 | 197/216 |
| Pythia 1.9.0 · cosine | 55/72 | 67/72 | 72/72 | 194/216 |
| Langrad 0.12.0 · fixed | 66/72 | 68/72 | 72/72 | 206/216 |
| Spyrm · fixed, exploratory | 61/72 | 63/72 | 72/72 | 196/216 |

Across 10,000 paired bootstrap samples, the Spyrm cosine result differed from Pythia by **+1.39 (-3.70 to +6.02)** percentage points and from Langrad by **-4.17 (-7.87 to -1.39)** points. The parenthesized ranges are 95% percentile intervals. Each draw resampled 24 whole prompts per task, keeping all three seeds together.

**A separate schedule check.** Giving Spyrm the same fixed learning rate as Langrad improved two ticket answers and lost three travel labels. The difference from Langrad was -4.63 (-8.33 to -1.85) points. We kept the original schedule in the benchmark. Comparing recipes on known examples can influence later choices. The intervals only measure variation within these examples.

**Failures to inspect.** Spyrm's cosine adapters sent Ben’s expired verification code to billing on all three seeds. They also failed all three times to produce the exact `car_rental` label for a request to book a car. On one attempt the model repeated a word until it reached the token limit. Validate generated labels before using them, and have a person check unfamiliar or ambiguous messages.

## What changed in training

The optional `--targets all` trains query, key, value and output in each attention block, plus gate, up and down in each feed-forward block. At rank eight across 30 layers this raises Spyrm's trainable count from 921,600 to 2,442,240. Pythia 1.9.0 has its own seven-target CLI setting. Langrad 0.12.0 already trains all seven.

These measurements use Spyrm's development tree based on 0.29.0 with [new MLX support](../scripts/fast_mlx.py). The released 0.29.0 CLI predates the change. For a private MLX experiment, add `--targets all` to a [training command](generative.md#fit-and-generate) and choose a fresh output directory. To resume a run, supply the same projection set, layer count, rank, seed and data. Keep these adapters and experiment logs local. PyTorch, the public adapter exchange and the GGUF exporter support attention adapters only. The training CLI still defaults to `qv`, the standard benchmark to `attn`.

## How we checked

- We used the [same CPU fixtures, checkpoints and scoring](three-way.md#training-and-exact-answers). Each task has 48 training, 12 validation and 24 test prompts. Seeds 42, 91 and 137 each get a new adapter. Every fit starts from the same SmolLM2-135M-Instruct weights. All use rank 8, scale 2, batch size 4, 48 updates, zero weight decay and validation every 12 updates. Selection uses validation loss. Greedy decoding stops at 12 new tokens. Exact match ignores only surrounding whitespace.
- We trained nine new Spyrm and nine new Pythia adapters with four warm-up steps and cosine decay from a peak rate of 0.0006. For Langrad we reused all nine fixed-rate fits from the [original report](three-way.json). The [checker](../scripts/all_projections.py) verifies the shared base, data hashes, versions and seeds and recomputes each score. It uses a copy of the original report for paired comparisons.
- After seeing the initial results we added **nine more Spyrm fits** at Langrad's constant 0.0006 rate with zero warm-up. This is exploratory. All other Spyrm settings stayed fixed. Differences in row sampling, validation arithmetic, initial values and numerical precision remain. Timings are diagnostic only. Jobs overlapped on one Mac with other workloads.
- The synthetic tickets and announcements are short, and the [CLINC150 travel requests](../datasets/travel.json) exclude unknown intents. The prompts were public before this test. A separate evaluation should use fresh questions representative of the intended workload. These numbers do not measure open-ended writing, document chat, Indonesian routing or production reliability.
- On the CPU, the packed MLX decoder and the reference implementation started with **420 identical tensors** across 30 layers. On two small examples, the largest relative L2 gradient difference before and after a weight perturbation was below 0.000004. The four-layer check with cached activations matched all 56 initial tensors. The original four-projection and two-projection checks matched all 240 and 120 initial tensors, respectively. These CPU spot checks cover the pinned SmolLM2 checkpoint. We also verified initial tensors on Apple Metal for SmolLM2 (420/420) and Qwen2.5-0.5B (112/112 with eight adapted layers). Relative L2 differences in gradients reached 0.0165 and 0.0094 respectively with reduced precision. No Metal training score is included here.

## Reproduce

Run these commands from the project root. The first two require only Python, the included public fixtures and the [saved predictions](all-projections.json).

```sh
python3 -B scripts/all_projections.py --compare docs/three-way.json
python3 -B -m unittest discover -s tests -p 'test_all_projections.py'
```

For fresh CPU fits, prepare the [MLX environment](mlx.md) and the [verified Pythia 1.9.0 CLI](short-answers.md#reproduce). This script uses a fresh directory and keeps the original records untouched. For independent Langrad runs, follow [the three-way procedure](three-way.md#reproduce) and give your summary file to `--compare`.

```sh
set -eu
py="$PWD/runtime/venv/bin/python"
small="$PWD/runtime/smollm"
pythia="$PWD/runtime/pythia-1.9.0/pythia"
work="$(mktemp -d)"
export RAYON_NUM_THREADS=2 OMP_NUM_THREADS=2 VECLIB_MAXIMUM_THREADS=2 OPENBLAS_NUM_THREADS=2
for engine in spyrm pythia
do
  for task in tickets travel notice
  do
    "$py" -B scripts/benchmark.py "$engine" --task "$task" --device cpu \
      --work "$work/$task" --base "$small" --targets all \
      --pythia "$pythia" --pythia-version 1.9.0 --seeds 42 91 137
  done
done
for task in tickets travel notice
do
  "$py" -B scripts/benchmark.py spyrm --task "$task" --device cpu \
    --work "$work/constant/$task" --base "$small" --targets all --fixed-lr --seeds 42 91 137
done
"$py" -B scripts/all_projections.py --collect "$work" > "$work/report.json"
"$py" -B scripts/all_projections.py --report "$work/report.json" --compare docs/three-way.json
"$py" -B scripts/verify_mlx.py --base "$small" --device cpu --targets all
"$py" -B scripts/verify_mlx.py --base "$small" --device cpu --targets all --smaller
```
