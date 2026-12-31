# Three short generation tasks on a Mac CPU

Spyrm 0.21.0 produced **17 more exact ticket replies** than [Pythia 1.3.1](https://github.com/PythiaLearning/pythia/tree/04020392c7a817b6311912d6ad229c1c6ff83e9e). Spyrm also generated nine more correct travel labels. Both reproduced every train announcement. Each task has **24 distinct test prompts**, repeated with three independently trained adapters per engine. The 72 outputs per row share prompts, so treating them as 72 independent examples would overstate the evidence.

| Task | Engine | Seed 42 | Seed 91 | Seed 137 | Exact matches | Median training time |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Tickets | Spyrm | 17/24 | 18/24 | 18/24 | 53/72 (73.6%) | 6.502 s |
| Tickets | Pythia | 12/24 | 14/24 | 10/24 | 36/72 (50.0%) | 8.410 s |
| Notices | Spyrm | 24/24 | 24/24 | 24/24 | 72/72 (100%) | 6.908 s |
| Notices | Pythia | 24/24 | 24/24 | 24/24 | 72/72 (100%) | 8.991 s |
| Travel | Spyrm | 17/24 | 18/24 | 19/24 | 54/72 (75.0%) | 10.385 s |
| Travel | Pythia | 15/24 | 14/24 | 16/24 | 45/72 (62.5%) | 15.991 s |

[Inspect all 432 outputs, prompts, targets, training times and hashes](benchmark.json). The [benchmark script](../scripts/benchmark.py) contains the fixtures, sampling code and both command lines. An exact match ignores only surrounding whitespace. Spelling, punctuation, casing and internal spaces count.

## Where the models struggled

**Tickets** require choosing billing, delivery, access or returns for an English paraphrase and copying the customer's name in the format `desk | name`. Each desk has six held-out questions. The largest difference was in billing, with 15/18 correct for Spyrm and 6/18 for Pythia. Name copying succeeded 72/72 and 71/72 times respectively. Spyrm missed six prompts on every seed. For example, both engines consistently routed “Can I swap the jacket for a large” to access. The target was returns.

**Notices** require writing one fixed sentence from a city and departure time. The test recombines familiar values in unseen pairs. The perfect scores show that both learned this template. The task cannot distinguish their performance on longer answers.

**Travel** requires generating the exact intent label for an English request. The script samples the bundled [CLINC150 subset](training.md) by Larson et al. (2019), [CC BY 3.0](../datasets/CLINC-LICENSE.txt), using a separate fixed seed of 2207. There are six training and three test requests for each of eight intents. Twelve validation cases come from a shuffled pool of two per intent. Out-of-scope cases are excluded. These prompts come from a published dataset, so pretraining overlap is possible.

The two synthetic tasks and the travel subset are small English tests. Names and labels recur, some routing choices are ambiguous, and published examples can influence later development. General writing quality, multilingual ability, the six agents' decisions and production routing accuracy all need separate evaluation.

## Experiment

- One Apple M6 Mac, macOS 27.2.1. Both CLIs trained and generated on CPU in float32. Pythia GPU trials on this machine failed with a Metal buffer mapping error. All scores and times above exclude those trials.
- Both used the same [SmolLM2-135M-Instruct checkpoint](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/tree/12fd25f77366fa6b3b4b768ec3050bf629380bac). Each task has 48 training rows, 12 validation rows and 24 test rows. Prompts are distinct across the three splits within each task. Travel repeats the same eight target labels. Pythia holds out the last 20% of the 60-row corpus, identical to Spyrm’s separate validation file.
- Both trained 921,600 LoRA parameters on all 30 layers' query, key, value and output projections, rank 8, scale 2 (alpha 16). Both masked prompt loss, used AdamW with zero weight decay, a peak learning rate of 0.0006, four warmup steps, cosine decay, batch size 4 and 48 updates. Both checked validation every 12 updates and saved the best adapter. All 18 runs selected update 48. Decoding was greedy with a 12-token maximum.
- Spyrm shuffles whole rows over four epochs. Pythia samples windows from concatenated rows, with 24 tokens for tickets and notices and 48 for the longer travel requests. Effective token counts, context, internal validation, initialization and numerical implementations differ. Equal update counts allow a comparison of these two CLI recipes. A different sequence length, tuning budget or runtime could change the outcome.
- Times span process launch through training command exit, including model loading, evaluation and checkpoint writes. Each median uses three runs on a single machine without controlled background load. A separate CPU agent experiment was running during the travel trials. Inference is excluded because Spyrm batches prompts in a single process and Pythia starts a process per prompt here. No GPU or inference speed claim follows.

## Reproduce

From a clean Spyrm checkout on Apple Silicon, follow the [MLX setup](mlx.md) and install Rust via rustup. The build used rustc 1.100.0 and unmodified Pythia source. Use a fresh work directory for each comparison. The first two commands download and verify the pinned local model and Python dependencies.

```sh
set -eu
python3 scripts/setup-mlx.py --install
python3 scripts/setup-mlx.py --verify
work="$(mktemp -d)"
git clone --depth 1 --branch v1.3.1 https://github.com/PythiaLearning/pythia.git "$work/pythia"
test "$(git -C "$work/pythia" rev-parse HEAD)" = 04020392c7a817b6311912d6ad229c1c6ff83e9e
(
  cd "$work/pythia"
  CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_CODEGEN_UNITS=12 \
    nice -n 12 rustup run stable cargo build --release --locked -p pythia-cli -j 4
)
for task in tickets notice travel
do
  for engine in spyrm pythia
  do
    runtime/venv/bin/python -B scripts/benchmark.py "$engine" \
      --task "$task" --device cpu --work "$work/$task" --base runtime/smollm \
      --pythia "$work/pythia/target/release/pythia" --seeds 42 91 137
  done
done
printf 'Results in %s\n' "$work"
```

Compare each engine and seed's JSON with the matching run in [the scorecard](benchmark.json). The dataset hash covers the ordered training, validation and test prompt-completion pairs serialized with the script’s `dump` function. The base hash covers `model.safetensors`. Timing varies by machine. The scorecard omits local file paths, model weights, optimizer states and raw logs.

## Separate six-agent comparison

We ran the offline Qwen 3.5 4B team for six cycles in a new workspace per version with discovery disabled. Each version made 36 local language-model decisions, two visits per dataset, with the same bundled data. Each specialist tried its own strategies. The two teams chose different actions and task orders. The results below use the last accepted checkpoint per task. We rechecked every stored test prediction against the corresponding weights with `scripts/verify.mjs`. Run time varied with CPU load.

| Router | 0.20.0 test correct | 0.21.0 test correct | In-scope wrong routes, old → new | Out-of-scope accepted, old → new | Field 01 correct, old → new |
| --- | ---: | ---: | ---: | ---: | ---: |
| Tools | 50/60 | 52/60 | 0 → 1 | 5 → 5 | 17 → 17 |
| Support inbox | 46/48 | 45/48 | 0 → 1 | 1 → 1 | 18 → 19 |
| Travel | 1,175/1,240 | 1,175/1,240 | 4 → 4 | 39 → 39 | 11 → 11 |
| All | 1,271/1,348 | 1,272/1,348 | 4 → 6 | 45 → 45 | 46/72 → 47/72 |

In Tools, the new team routed three requests that had previously gone to review. Two were correct and one went to the wrong destination. Inbox lost one previously correct answer. See [the recorded decisions, changed case indices and field predictions](agent-check.json). The arrays use 0.20.0 first and 0.21.0 second. The loss of one inbox answer involved confusing returns with delivery. Aggregate false accepts were unchanged, but one outside example failed where another improved. In the 72 field checks, in-scope wrong routes increased from zero to one. Repeated public tests are regression checks. These small differences cannot establish a reliable advantage. Validation protections do not guarantee safer behavior in deployment. Keep human review enabled.

To run another six cycles, install [the agent runtime](agents.md), point `SPYRM_TEACHER` to local Qwen weights, then run `node scripts/agent-check.mjs > agent-check.json`. This script starts from temporary storage, stops the workers and removes its own temporary files. To compare the previous implementation, copy this script into the scripts directory of the 0.20.0 source (commit eddfdf4). Language model choices may differ. The measurements above used the same six-cycle protocol with a separate verifier. Adding live fit events after the trial started did not change the choice logic.

A separate check started with five existing 0.20.0 gallery models and tested the new class-frequency blend on each, with all four stress tests and the safe admission objective. Two proposals qualified, gaining one validation answer each. The internal test total stayed at 1,423/1,523 and Field 01 stayed at 78/120. Those longer-running models had a different history from the fresh six-cycle comparison above.
