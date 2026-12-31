# Comparing three studies with Pythia 1.5.0

## The original 176 questions

[Open the evidence](../public/retest.json) or visit `/research.html?study=field&task=brief&version=1.5.0#benchmark`. The first chart for 1.3.1 stays available underneath the version table. Change the task or seed to inspect the same comparison.

## Scope

We took the [original field run](../public/field-benchmark.json), froze its 528 Spyrm answers and 528 answers from Pythia 1.3.1 and reran [Pythia 1.5.0](https://github.com/PythiaLearning/pythia/releases/tag/v1.5.0) on CPU. This adds eight newly trained adapters and 1,056 decoder outputs. It adds no new questions. For two additional studies see [longer writing and nine languages](#longer-writing-and-nine-languages). The six-agent exam uses different checkpoints.

The two implementations begin with the same Qwen2.5-0.5B-Instruct weights. The newer Pythia generator uses INT8 on CPU, so the version comparison includes changes in arithmetic as well as training. Each release uses its native decoder. Both use greedy sampling. The primary comparison fixes the repetition penalty at 1.0. A second pass over the very same new weights uses 1.1, the new Pythia default for this option. This does not reproduce its default temperature.

Each column before training counts one answer per prompt. The combined column after training counts the two seeds 42 and 91 together. Repeated checks of the same question are paired. With a single seed selected, both columns have the same denominator. IFEval applies the writing adapter. Neither engine trains on IFEval in this study.

| Task | Prompts | Maximum new tokens | Pass rule |
| --- | ---: | ---: | --- |
| MoMA | 48 | 96 | Exact reference after trimming outer whitespace. Two instructions share an artwork. |
| Databricks Dolly | 24 | 256 | At least 12 word units, at most 15% repeated four-word groups and no broken special markers |
| OpenAssistant | 16 | 256 | Same mechanical writing check |
| GSM8K | 64 | 256 | Last parsed number agrees with the reference |
| IFEval | 24 | 256 | Every supported constraint in the prompt passes |

Passing a writing check does not establish quality, originality, accuracy, or completeness. A response reaching the token cap may pass. The evidence records these caps. We do not import loss measurements from the 1.3.1 chart into the new decoder comparison. For math, inspect the rationale separately. A correct final number can follow an incorrect explanation.

`gaps.primary` subtracts the new Pythia rate from the Spyrm rate. `loops` repeats that comparison at 1.1. `version` compares 1.5.0 with 1.3.1 at 1.0. `penalty` compares 1.1 with 1.0 on the newer release. `learning` compares the newer trained adapters to their own frozen baseline at 1.0. Intervals use 5,000 paired bootstrap draws with seed 23. Both seeds and both prompts about one artwork stay together. The 95% intervals describe variability on these tasks with the two training seeds fixed. These exploratory comparisons have no multiple-testing correction.

## Reproduce privately

Prepare the models, data, and Python environment in the [benchmark guide](field-benchmark.md#prepare-a-private-checkout). Use a separate directory for the new CLI so existing benchmarks still use their pinned release. Run on the CPU with the local Python interpreter that has MLX and the benchmark dependencies. An Apple GPU is needed by the measured MLX installation.

```sh
umask 077
git clone https://github.com/PythiaLearning/pythia.git runtime/pythia-1.5.0
git -C runtime/pythia-1.5.0 checkout --detach ff593a045a01fc65825b304f70214a842672d15d
cargo build --release --locked --jobs 2 --manifest-path runtime/pythia-1.5.0/Cargo.toml -p pythia-cli
export HF_HUB_OFFLINE=1 TOKENIZERS_PARALLELISM=false
export VECLIB_MAXIMUM_THREADS=2 RAYON_NUM_THREADS=2
for step in align run report
do
  runtime/venv/bin/python -B scripts/release_native.py "$step" \
    --checkout runtime/pythia-1.5.0 --work runtime/retest-1.5.0 || break
done
```

### Check for responses that hit the writing limit

This extra diagnostic was added after observing the initial scores. A passing mechanical check can conceal a cutoff at 256 tokens. The version table also shows how many outputs hit the cap and how many passed below it. Both counts use the full denominator. Stopping below 256 tokens cannot certify a complete response.

The original Pythia token counts come from its native output logs. For Spyrm, the check replays all 120 writing and conversation answers on CPU and requires exact agreement with the saved text before accepting the decoder's token count. Hashing the original output protects the match to the published field record. The replay is excluded from the count of new answers. With the original field artifacts, attach this diagnostic to a copy of the new native report.

```sh
runtime/venv/bin/python -B scripts/release_lengths.py --work runtime/retest-1.5.0/lengths \
  --attach runtime/retest-1.5.0/retest.json
```

For an independent run with different local training artifacts, the main native comparison still uses the published reference. The optional attachment requires the exact original checkpoints and unmodified outputs. It refuses a mismatch.

### Provenance

The alignment command checks the exact encodings and masks of the 540 training and validation records against pinned files. Each adapter has its own validation history. Use a new work directory for an independent repeat. A restart can reuse completed adapters and per-prompt checkpoints for an unchanged protocol. Keep logs, weights, inputs and raw outputs private. The report command checks the weights, per-prompt records and native token counts and writes `runtime/retest-1.5.0/retest.json`. Local toolchains may produce different binary hashes or numerical results. A local repeat leaves the shipped evidence in place.

## Longer writing and nine languages

Two separate studies add 132 distinct requests and four new Pythia 1.5.0 adapters. They reuse Spyrm and Pythia 1.3.1 answers from those same studies. The larger release comparison now includes 308 requests, 12 newly trained adapters and 1,848 new Pythia outputs across the three sets. The repeated prompts and decoding settings mean these outputs are dependent. Report the studies separately.

| Study | Train | Validation | Prompts | Limit | Primary check |
| --- | ---: | ---: | ---: | ---: | --- |
| [Free writing](../public/notebooks-retest.json) | 72 | 12 | 24 | 896 | Both predeclared cues appear |
| [Nine languages](../public/languages-retest.json) | 216 | 36 | 108 | 256 | Lingua detects the expected language |

- Visit `/research.html?study=notebooks&task=targetLanguage&version=1.5.0#benchmark` or switch the study to `languages`.
- The checks apply to the native responses. The lower chart can show reference loss from the original comparison. We compute no equivalent loss from 1.5.0 generated text.
- The first two rows use the earlier outputs. Each new row has a separate frozen baseline generated with that row’s repetition penalty. The two new rows use the same fitted adapters. The table shows unrecognized language and repetition counts separately. Fewer flags are preferable. A passage can meet the cues, match the language and still fail the request.
- The downloadable `gaps` compare Spyrm with each of the new Pythia rows on the primary check. The interface shows the paired difference and the 95% interval at 1.0. We resample prompts together with both seeds 5,000 times. A single seed shows counts only.
- See the [longer writing](writing-course.md) and [language](language-study.md) guides for sources and limitations. Follow both preparation steps, including the writing test files and Lingua. Use the same checkout and compute limits as above.

```sh
set -e
umask 077
export PYTHONPATH="$PWD/runtime/comparisons/languages/tools"
for step in align run report
do
  runtime/venv/bin/python -B scripts/release_language.py "$step" writing \
    --checkout runtime/pythia-1.5.0 --base runtime/qwen2.5 \
    --input runtime --work runtime/retest-writing
  runtime/venv/bin/python -B scripts/release_language.py "$step" languages \
    --checkout runtime/pythia-1.5.0 --base runtime/qwen2.5 \
    --input runtime/comparisons/languages/course.json --work runtime/retest-languages
done
```

The standalone runner checks the same training files, masks, settings, questions and order using a fixed digest. The original measurement used a research driver with these same settings. We rechecked every saved answer with the standalone scoring code. The producer and binary hashes are specific to each run. Keep working directories private and separate. The report command always uses the frozen Spyrm evidence shipped with the release as the reference. It writes a compact JSON comparison without storing any row text in that file.
