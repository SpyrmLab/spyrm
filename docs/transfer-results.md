# Which answers changed after training?

[Inspect each prediction](https://spyrmlab.github.io/spyrm/results.html) · [Raw runs](transfer-results.json) · [Prompt selection and licenses](transfer-030.md) · [Training script](../scripts/transfer.py)

We trained 54 adapters from scratch on two model sizes. Each job used 48 training pairs, 12 validation pairs and 48 test prompts for one task. The test prompts include the original 24 and [24 more](transfer-030.md). Three tasks give 144 distinct English test prompts. Each one appears under three training seeds. The comparison measures short, exact replies. It cannot predict performance on Indonesian, open-ended writing, unfamiliar categories or real support traffic.

[Follow-up on 48 additional CPU prompts](cpu-followup.md) · Both Spyrm schedules matched 125 of 144 attempts. Langrad matched 122. This separate test covers only tickets and travel.

## Exact answers

**With Qwen on Metal, Spyrm matched 416 of 432 answers and Langrad matched 413.** Both matched 207 of 216 on the new prompts. With SmolLM2 on CPU, Langrad led by nine replies overall. Changing the Spyrm ordering on CPU gained two answers on the original set and lost two on the new set. We kept the standard training mode available.

| Hardware and recipe | Original /216 | New /216 | Tickets /144 | Travel /144 | Announcements /144 | Both /432 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| CPU · Spyrm Structured | 199 | 201 | 120 | 136 | 144 | 400 |
| CPU · Spyrm shuffled | 197 | 203 | 121 | 135 | 144 | 400 |
| CPU · Langrad 0.12.0 | 206 | 203 | 127 | 138 | 144 | 409 |
| CPU · Pythia 1.9.0 | 194 | 184 | 111 | 132 | 135 | 378 |
| Metal · Spyrm Structured | 209 | 207 | 139 | 133 | 144 | 416 |
| Metal · Langrad 0.12.0 | 206 | 207 | 133 | 136 | 144 | 413 |

The ticket task requires a correct desk and the exact customer name. Travel requests use eight CLINC150 intent labels. Announcements must copy two fields into a fixed sentence. The first and last tasks are synthetic. A valid paraphrase can miss an exact match.

For example, a model that returns `book_car` for a rental request has produced a plausible phrase that an integration expecting `car_rental` would reject. Another failure was routing a delayed password reset email to the delivery desk. Constraining the spelling of labels cannot resolve a plausible but wrong route.

## What the comparison controls

- Every row comes from a new fit on the same Mac, with no retained weights from earlier runs. Seeds 42, 91 and 137 each use LoRA rank 8, scale 2, seven projections per layer, batch 4, zero weight decay and 48 updates. Validation every 12 updates selects the lowest-loss adapter. Held-out prompts go to greedy inference without labels. The answer budget is 12 tokens. Only outer whitespace is ignored. No postprocessing, output restriction or voting contributes to the scores above.
- **CPU.** All four rows use [SmolLM2-135M-Instruct](../scripts/setup-mlx.py) with 2,442,240 trainable parameters and a peak rate of 0.0006. Spyrm and [Pythia 1.9.0](https://github.com/PythiaLearning/pythia/releases/tag/v1.9.0) use four warm-up steps and cosine decay. Pythia reserves a fifth of the input corpus for validation. The two Spyrm fits differ only in how they order training examples. The previous recipe shuffles. Structured spreads answers across each epoch according to their first varying token. The model sees each training row once per epoch.
- **Metal.** Spyrm and Langrad both train [Qwen2.5-0.5B-Instruct](../scripts/setup-world.py) on the GPU with 4,399,104 trainable parameters and a peak rate of 0.0002. Spyrm uses MLX, the same warm-up and cosine schedule and balanced order. Langrad uses its native GPU gradient path, CPU optimizer and CPU validation and decoding. Both use raw prompts without a chat template. This comparison changes the model as well as the device from the CPU experiment.
- Both tracks use [Langrad 0.12.0 at the pinned commit](https://github.com/useLangrad/langrad/tree/9f414b5baab5b1183fc83d925c64539da39b10b1) through its reference trainer, fixed learning rate and seeded schedule. The [shared harness](../scripts/three_way.py) keeps the lowest mean validation loss. Initialization, numeric precision, example order and loss averaging differ across engines. The recorded seconds have different timing boundaries and jobs ran concurrently. Do not rank speed from these records.
- The original prompts were public. We tried three rates/schedules on the SmolLM2 validation data and checked the balanced order there before scoring the new prompts. We chose to add the larger-model comparison after seeing initial ticket scores. Treat those results as exploratory. Public source data may be in pretraining. The second set is now public, so reserve new examples for subsequent model selection.

### How much could the gaps vary?

These are differences in percentage points between Spyrm Structured and the listed recipe over the two sets. We drew 10,000 paired bootstrap samples, independently resampling 24 prompts in each task and split while keeping each prompt's three seeds together. The 95% percentile ranges describe variation within these samples. They omit uncertainty about task design, pretraining and future users.

| Comparison | Difference | 95% range |
| --- | ---: | ---: |
| CPU · shuffled Spyrm | 0.00 | −1.16 to +1.39 |
| CPU · Langrad | −2.08 | −4.40 to 0.00 |
| CPU · Pythia | +5.09 | +1.39 to +8.80 |
| Metal · Langrad | +0.69 | −1.62 to +2.78 |

The interval against Langrad on Metal includes zero. The three-reply difference is too small to support a general lead.

## Restricting labels

[Run the separate study](../scripts/label_check.py) · [All replies](label-results.json)

We retrained both Spyrm presets and both Langrad references with seed 42. We used the remaining 192 in-scope requests in the bundled CLINC150 test split and the first 32 unrelated requests after duplicate filtering. Spyrm decoded each prompt twice with the same weights. The optional restriction uses only the eight labels in the training split. Langrad got the same prompts with its regular greedy decoder. We added the Langrad runs after the Spyrm check. This is an exploratory comparison on a single seed.

| Model and decoding | Correct /192 | Invalid /192 | Unrelated assigned a known label /32 |
| --- | ---: | ---: | ---: |
| SmolLM2 · Spyrm raw | 160 | 7 | 6 |
| SmolLM2 · Spyrm restricted | 164 | 0 | 32 |
| SmolLM2 · Langrad raw | 172 | 6 | 7 |
| Qwen · Spyrm raw | 185 | 0 | 0 |
| Qwen · Spyrm restricted | 185 | 0 | 32 |
| Qwen · Langrad raw | 186 | 3 | 2 |

For SmolLM2, forcing a choice recovered four correct answers but also produced 26 more false routes. For Qwen it added 32 false routes with no gain on the in-scope score. The restriction is off by default.

An invalid answer is text outside the eight labels. On unrelated inputs even a valid label is a false route. Free generation outside the label set may also be nonsense. A downstream system must detect and review these cases. Only enable restrictions for pre-screened messages that need one of the listed answers.

## Reproduce

Recompute the published results offline with Python 3.11 or later. The check compares every answer shown in the browser against the raw predictions.

```sh
python3 -B scripts/transfer.py check
python3 -B scripts/label_check.py
python3 -B tests/test_transfer.py
```

For a fresh run, prepare the [CPU runtime, weights and frozen Cargo cache](three-way.md#reproduce) and use a Mac with Metal for the larger model. The commands below assume the same variables `py`, `small`, `qwen`, `lang` and `pythia` and the same thread limits. Use a new private working directory. Each training command reads local files and writes measurements. The two Langrad harnesses build offline from the pinned Git archive. Their only changes to the original benchmark harness are prompt count, model-specific EOS and rate, and selection of the GPU gradient path for Qwen.

```sh
set -eu
out="$(mktemp -d)"
for mode in shuffle structured
do
  "$py" -B scripts/transfer.py "$mode" --work "$out" --base "$small"
done
"$py" -B scripts/transfer.py pythia --work "$out" --base "$small" --tool "$pythia"
"$py" -B scripts/transfer.py langrad --work "$out" --base "$small" --tool "$lang"
"$py" -B scripts/transfer.py structured-qwen --work "$out" --base "$qwen"
"$py" -B scripts/transfer.py langrad-qwen --work "$out" --base "$qwen" --tool "$lang"
"$py" -B scripts/transfer.py collect --work "$out" > "$out/report.json"
"$py" -B scripts/transfer.py check --report "$out/report.json"
"$py" -B scripts/transfer.py browser --report "$out/report.json" > "$out/browser.json"
"$py" -B scripts/label_check.py --smollm "$small" --qwen "$qwen" --langrad "$lang" > "$out/labels.json"
```

Replays validate internal consistency. They cannot prove that a measurement came from a particular machine. Hardware and library differences can change the answers. Keep adapters, private examples and local logs out of public reports.
