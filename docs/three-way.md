# Three local AI runtimes on the same machine

December 31, 2026 · [Recorded replies and scores](three-way.json) · [Runner and scorer](../scripts/three_way.py) · [Reproduce](#reproduce)

**Follow-up.** [Training seven projections](all-projections.md) gives Spyrm and Pythia the same number of trainable parameters as Langrad. The original recipes and their recorded results stay below.

## After training on a task

**Langrad performed best on customer tickets and travel requests.** Spyrm came second on both. These results describe three training recipes on one small language model. They do not establish how well a desktop assistant works on real messages.

| Exact answers | Spyrm 0.29.0 | Pythia 1.9.0 | Langrad 0.12.0 |
| --- | ---: | ---: | ---: |
| Ticket desk and customer name | 53/72 | 34/72 | 66/72 |
| Travel intent | 54/72 | 43/72 | 68/72 |
| Fixed-format announcement | 72/72 | 72/72 | 72/72 |
| All three tasks | 179/216 | 149/216 | 206/216 |

**There were 72 distinct prompts.** Each row covers 24 prompts repeated over three training seeds. Spyrm and Pythia adapted 921,600 parameters each. Langrad's trainer adapted 2,442,240 parameters at a fixed learning rate. The projection count and other recipe differences matter when interpreting this table. See the [follow-up with seven projections on all three](all-projections.md).

For a rough estimate of uncertainty we resampled whole prompts, keeping the three seeds together and drawing 24 prompts per task each time. Across 10,000 paired bootstrap samples, Spyrm's difference in exact answers was +13.89 (+6.94 to +21.30) percentage points relative to Pythia, and −12.50 (−18.98 to −6.48) points relative to Langrad. Parentheses show the 95% percentile range. These ranges describe variation within these fixtures. They do not account for different prompts, languages or training recipes.

### Look at the mistakes

- A customer named Ben reported an expired verification code. On seed 42, Pythia sent him to access. Spyrm and Langrad sent him to billing.
- A customer named Paul asked for a replacement for a broken item. All three sent him to delivery on seed 42. The fixture expected returns.
- On a travel question about whether flight DL123 would arrive on time, Langrad produced the accepted label `flight_status` on seed 42. Spyrm produced `flight_details` and Pythia produced `lost_luggage`.

The [earlier two-way run](short-answers.md) also gave Spyrm 179 and Pythia 149. We ran training again. All 216 Spyrm replies matched the earlier ones. Seven Pythia replies changed. It got two more tickets right and two fewer travel labels right.

## What happens without training

A separate test asked an unmodified Qwen model for an exact answer within eight generated tokens. Every reference fits in at most three tokens. Spyrm and Langrad returned the same strings for all 96 prompts, including mistakes. All three agreed on 78 after trimming surrounding whitespace.

| Exact responses | Spyrm | Pythia | Langrad |
| --- | ---: | ---: | ---: |
| Travel label | 14/24 | 13/24 | 14/24 |
| Ticket desk and customer name | 0/24 | 0/24 | 0/24 |
| Arithmetic in English | 0/12 | 0/12 | 0/12 |
| Same arithmetic in Indonesian | 0/12 | 0/12 | 0/12 |
| Route with a listed gate | 1/12 | 3/12 | 1/12 |
| Route missing from the list | 0/12 | 0/12 | 0/12 |
| Total | 15/96 | 16/96 | 15/96 |

**The strict format explains some failures.** For a question about the Awan route, Pythia wrote “Awan uses Gate 10.” The program expected `10`. Spyrm and Langrad spent the available tokens on “The gate number for Awan is” and stopped. There were also outright errors. Given 14 pens, 6 sold and 5 added, all three returned 19 in English. The correct answer is 13.

This checks a short-output contract. The bilingual arithmetic slice uses 12 problems translated into two languages. The one-answer difference overall gives little evidence of a meaningful advantage. The two studies use different model families and prompts, so subtracting their scores would misstate the effect of training.

## What we tested

We ran these studies on one Apple silicon Mac running macOS 27.2.1, Python 3.12.13 and Rust 1.100.0. We used the [Spyrm 0.29.0 source](https://github.com/SpyrmLab/spyrm/tree/48bf5cb0db47fc8c90a66b15c5455c6f36e1cad5), the [Pythia 1.9.0 release CLI](https://github.com/PythiaLearning/pythia/releases/tag/v1.9.0) and the [Langrad 0.12.0 source](https://github.com/useLangrad/langrad/tree/9f414b5baab5b1183fc83d925c64539da39b10b1). The Apple silicon Pythia binary and release archive matched the fingerprints in our [previous CPU study](../public/cpu-check.json).

All three used the CPU. The training and prediction jobs overlapped with each other and other work on this Mac. We limited Rayon, OpenMP, OpenBLAS and Accelerate via environment variables where supported. These limits do not guarantee a particular number of cores. Some engines load once per question, others once per batch. The training durations in the [raw record](three-way.json) are diagnostic only. For Spyrm and Pythia they include a CLI launch, model load, training, validation and disk save. The Langrad timer runs inside the Rust process through the final validation and in-memory adapter selection. **Do not use these times to rank the engines.**

### Training and exact answers

We trained 27 adapters from scratch on the same [SmolLM2-135M-Instruct snapshot](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/tree/12fd25f77366fa6b3b4b768ec3050bf629380bac). We used the [existing public fixtures](../scripts/benchmark.py) in English. For each task the three engines received the same 48 training rows, 12 validation rows and 24 test prompts. Each engine ran seeds 42, 91 and 137. The 72 distinct test prompts have been used before. The synthetic tickets and announcements cover only a few templates. Travel uses three requests per intent from our [CLINC150 subset](../datasets/travel.json), Larson et al. (2019), [CC BY 3.0](../datasets/CLINC-LICENSE.txt). There are no unknown intents in this set.

All jobs used rank 8, scale 2, batch size 4, 48 updates, a maximum rate of 0.0006 and zero weight decay. All tested greedy decoding up to 12 new tokens. Scoring trims whitespace at both ends and requires an exact match. A correct desk with the wrong name fails the ticket task. A plausible synonym for an intent still fails the routing contract.

- Spyrm and Pythia used the [earlier attention-only protocol](short-answers.md#method-and-limitations), with four warm-up steps and a cosine schedule. Pythia accepts a concatenated training file and reserves 20% for validation. Its sequence limits are 24 tokens for tickets and notices and 48 for travel. Spyrm takes separate files.
- Langrad's [reference trainer](https://github.com/useLangrad/langrad/blob/9f414b5baab5b1183fc83d925c64539da39b10b1/crates/engine/src/train.rs) adapts seven projections per layer, including the feed-forward network. We used its fixed learning rate of 0.0006, a gradient norm cap of 1 and four passes through its seeded schedule. The test harness uses the pinned tokenizer to encode the prompt and completion separately, appends the end token, and masks the prompt. It supplies no extra replay data. It keeps the adapter with the lowest mean validation loss across the four epochs. The upstream CPU model, KV cache, tokenizer and sampler decode the test prompts without a chat template.

The projection count, learning-rate schedule, sampling of training examples, validation arithmetic and token coverage can all change the outcome. This comparison measures these specified training recipes at the same number of updates. It cannot isolate the effect of the runtime alone.

### Base-model check

This separate check gives all three the same [Qwen2.5-0.5B-Instruct snapshot](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct/tree/7ae557604adf67be50417f59c2c2f167def9a775), no adapter, no tools, an empty conversation, the same system and user turns and a greedy limit of eight tokens. Each reference answer fits this budget. Spyrm and Pythia receive identical serialized ChatML prompts. The script compares Pythia's `tokenize` output and Langrad's conversation token IDs with the pinned tokenizer for every case.

The 48 English travel and ticket requests reuse the earlier fixture but add explicit output instructions. The 24 arithmetic prompts pair 12 sets of small whole numbers in English and Indonesian. The last 24 ask about 12 fictional routes. Each route has one supported question and one control where the correct gate is reassigned to a different route. The instruction asks for `UNKNOWN` when the requested route is absent. Six pairs use each language. These narrow synthetic controls measure whether the model follows one rule given the text directly. They skip retrieval, file parsing and the apps' own document workflows.

## Reproduce

From the source root, rescore the recorded outputs without models or external runtimes.

```sh
python3 -B scripts/three_way.py check
python3 -B tests/test_three_way.py
```

For a fresh CPU run, prepare a Python 3.12 [MLX environment](mlx.md), the verified [SmolLM2 files](../scripts/setup-mlx.py), the [Qwen files](../scripts/setup-world.py) and a Pythia 1.9.0 CLI suitable for your machine. On macOS, MLX needs access to Metal during initialization even for CPU decoding. Set the first four paths below to the local inputs. The benchmark script is included in this checkout. For an exact historical replay, copy it into the scripts directory of a clean [source snapshot](https://github.com/SpyrmLab/spyrm/tree/48bf5cb0db47fc8c90a66b15c5455c6f36e1cad5) before running the commands. Review the pinned upstream code before building it. The harness extracts a Git archive into a temporary directory and compiles small adapters with Cargo in frozen mode. It does not edit your Langrad checkout.

```sh
set -eu
py="$PWD/runtime/venv/bin/python"
small="$PWD/runtime/smollm"
qwen="$PWD/runtime/qwen2.5"
pythia="$PWD/runtime/pythia-1.9.0/pythia"
work="$(mktemp -d)"
lang="$work/langrad"
export CARGO_HOME="$work/cargo-cache" CARGO_TARGET_DIR="$work/target"
export CARGO_BUILD_JOBS=2 CARGO_PROFILE_RELEASE_DEBUG=0
export RAYON_NUM_THREADS=2 OMP_NUM_THREADS=2 VECLIB_MAXIMUM_THREADS=2 OPENBLAS_NUM_THREADS=2
git clone https://github.com/useLangrad/langrad.git "$lang"
git -C "$lang" checkout --detach 9f414b5baab5b1183fc83d925c64539da39b10b1
cargo build --manifest-path "$lang/Cargo.toml" --locked --release -p engine --lib

for task in tickets travel notice
do
  for engine in spyrm pythia
  do
    "$py" -B scripts/benchmark.py "$engine" --task "$task" --device cpu \
      --work "$work/$task" --base "$small" --pythia "$pythia" \
      --pythia-version 1.9.0 --seeds 42 91 137
  done
done
"$py" -B scripts/three_way.py train-langrad "$lang" "$small" "$work"
"$py" -B scripts/three_way.py predict spyrm "$qwen" > "$work/spyrm-base.json"
"$py" -B scripts/three_way.py predict pythia "$qwen" "$pythia" > "$work/pythia-base.json"
"$py" -B scripts/three_way.py predict langrad "$qwen" "$lang" > "$work/langrad-base.json"
"$py" -B scripts/three_way.py collect "$work" > "$work/summary.json"
"$py" -B scripts/three_way.py check "$work/summary.json"
```

The reproduction runs jobs sequentially to limit memory pressure. Numerical differences across systems can change generated text. Keep the scratch directory private. It contains adapters and logs with local paths. The distributed summary contains only predictions for the public and synthetic fixtures, scores, timings and reproducibility metadata.
