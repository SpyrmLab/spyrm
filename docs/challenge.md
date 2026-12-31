# Reports, nine languages and two-step reasoning

We trained Spyrm 0.22.0 and [Pythia 1.3.1](https://github.com/PythiaLearning/pythia/tree/04020392c7a817b6311912d6ad229c1c6ff83e9e) from the same SmolLM2-135M-Instruct checkpoint on one Apple M6 CPU. [Read all 392 predictions, prompts, targets, seeds and scores](challenge.json). The [runner](../scripts/challenge.py) invokes both engines locally. Each task uses a separate adapter. These measurements concern narrow synthetic tasks. They cannot establish a general advantage in writing, translation or reasoning.

## First run

| Task | Train / validation / test | Steps | Spyrm exact | Pythia exact |
| --- | --- | ---: | ---: | ---: |
| Five-part report | 16 / 4 / 4 | 32 | 0/8 | 0/8 |
| Ferry notices | 72 / 18 / 18 | 72 | 27/36 | 3/36 |
| Two linked facts | 64 / 16 / 16 | 64 | 32/32 | 17/32 |

Every row counts the same test prompts twice, once per independently trained seed (42 and 91). A report contains roughly 300 tokens. The model must reuse the correct ship, port, person and flag across a fixed English template. Neither engine matched even a full paragraph at 32 steps. Each notice uses one of nine fixed formats, two test prompts per language. The reasoning task asks for a color and port by following a boat to its color and that color to its port. Each of eight sets of facts is queried twice with a different boat. Spyrm answered both queries correctly on 16/16 pairs across the two seeds. Pythia did so on 1/16.

## Follow-up experiments

After inspecting the first results we extended training for reports and notices for both engines. We changed batch size, update count, warmup and learning rate together. These are exploratory results on the same test prompts. We then repeated inference with eight unfamiliar port names in place of the original vocabulary. Those substitutions were absent from the fine-tuning data. Pretraining exposure is unknown. The new-port rows use existing checkpoints with no additional updates.

| Task | Steps | Spyrm exact | Pythia exact | Spyrm new ports | Pythia new ports |
| --- | ---: | ---: | ---: | ---: | ---: |
| Five-part report | 112 | 8/8 | 8/8 | 8/8 | 7/8 |
| Ferry notices | 216 | 34/36 | 28/36 | 34/36 | 20/36 |
| Two linked facts, original fit | 64 | 32/32 | 17/32 | 30/32 | 16/32 |

For reports, the two engines matched all 40 paragraphs with familiar names. With new names, Spyrm matched 40 paragraphs and Pythia matched 35. With new names in the reasoning task the engines solved 14/16 and 1/16 pairs respectively. All comparisons ignore leading and trailing whitespace only. A valid paraphrase or a punctuation change can count as a miss. Each language below has two examples repeated with two seeds.

| Language | Spyrm 216 | Pythia 216 | Spyrm new ports | Pythia new ports |
| --- | ---: | ---: | ---: | ---: |
| English | 4 | 1 | 4 | 1 |
| Spanish | 4 | 4 | 4 | 2 |
| French | 4 | 4 | 4 | 2 |
| German | 4 | 4 | 4 | 4 |
| Portuguese | 4 | 4 | 3 | 4 |
| Japanese | 4 | 4 | 4 | 2 |
| Korean | 4 | 3 | 4 | 1 |
| Chinese | 2 | 2 | 4 | 2 |
| Indonesian | 4 | 2 | 3 | 2 |

## Method

- The [fixture generator](../engine/curriculum.mjs) reserves series zero for the CPU comparison. The [automatic lab](generative.md) separately uses other names, Qwen-selected training settings and its own evaluations. No saved automated model enters this experiment.
- Both engines use the same [base weights](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/tree/12fd25f77366fa6b3b4b768ec3050bf629380bac) and the same training and validation rows. Pythia receives the validation rows as the final 20% of the input. Test prompts are held out of fitting. Matching seeds specify two initializations per engine. The underlying random number generators differ.
- Each model trains 921,600 LoRA parameters across all 30 attention layers with rank 8, scale 2 (alpha 16), Q/K/V/O targets, AdamW, no weight decay and cosine decay. The initial recipe uses 0.0006 peak learning rate, four warmup steps and four passes worth of updates. Batch size is 2 for reports and 4 otherwise. Follow-ups use 0.001 and five warmup steps, batch 1 for reports and 2 for notices.
- Both check validation at intervals of training rows divided by batch size. Each engine selects by its own validation loss. Spyrm's extended multilingual seed 91 selected step 144. All other runs selected the last step. Greedy decoding allows 384, 64 and 24 new tokens for reports, notices and two-step lookups respectively.
- Spyrm shuffles full examples, masks prompt loss and trains through EOS. Pythia samples windows of 352, 64 and 40 tokens respectively from concatenated rows. Context, examples seen per update and actual supervised token counts can differ. Jobs overlapped with other local work. These scores compare recipes. They provide no speed ranking or estimate of general intelligence.

## Reproduce

Follow the [earlier setup](benchmark.md#reproduce) through the build of the pinned Pythia CLI. Keep the shell variable `work` pointing at that directory. Use Python 3.11+ and Node 22+. The command writes raw predictions and logs to separate folders and rejects existing results.

```sh
set -eu
pythia="$work/pythia/target/release/pythia"
run_challenge() {
  runtime/venv/bin/python -B scripts/challenge.py --base runtime/smollm --pythia "$pythia" "$@"
}
for task in long multi logic
do
  run_challenge "$task" --work "$work/first"
done
for task in long multi
do
  run_challenge "$task" --work "$work/extended" --extended
  run_challenge "$task" --work "$work/extended" --extended --transfer
done
run_challenge logic --work "$work/first" --transfer
npm test
```

The test suite regenerates all prompts and reference answers and re-scores the saved outputs without model weights. Floating point differences can affect a fresh training run.
