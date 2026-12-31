# Multilingual writing

The six agents practice short stories, explanations, dialogue, letters and instructions from public datasets. The writing course is optional. A new installation without these files keeps the original schedule.

## Enable it

Follow the [language lab installation](field-lab.md#install-the-language-lab) through the local models and original member lessons. For an existing installation, run the following while the lab is idle.

```sh
set -e
umask 077
uv run --no-project --python 3.12 --with pyarrow==22.0.0 python -B scripts/setup-world.py --install --members --writing
runtime/venv/bin/python -B scripts/setup-world.py --verify --members --writing
npm run doctor -- --full
```

Restart the private lab to load `runtime/writing-lessons.json`. When the language schedule is enabled, no further action is necessary. Existing decisions and manual runs remain in place.

The two extra training shards total about 201 MB. On a disconnected machine use `--prepare` with the verified input files. Only `--benchmark` writes a separate `writing-tests.json`. The service never loads that test file. Preparation checks source lengths and SHA-256 digests. The lab accepts one exact training file. Missing or mismatched bytes leave the earlier lessons in effect.

## What changes

After seven individual visits, each agent takes four writing assignments in four languages on each visit. These replace four of its ordinary writing examples. They preserve the four existing longer pieces, the subsequent workshop, validation, review and both wording probes. The same time is not guaranteed. Longer completions require more token processing.

Across six agents, three rotations cover the 72 training records once. Each agent completes the entire pool in 18 visits with the course installed. Installation in the middle of a rotation picks up at the current position. The first seven visits use the original selection. A training run still has 100 examples and 50 optimizer steps. A new model still needs to meet all the [selection rules](field-lab.md#read-a-decision).

| Split | English | Spanish | Each of the other seven languages | Total |
| --- | ---: | ---: | ---: | ---: |
| Practice | 18 | 12 | 6 | 72 |
| Validation | 3 | 2 | 1 | 12 |
| Test | 6 | 4 | 2 | 24 |

The remaining languages are French, German, Brazilian Portuguese, Japanese, Korean, Chinese and Indonesian. This is a small, purposefully selected course. The mix of tasks differs between languages. Prompts have distinct normalized text. Some use related formats, especially Japanese headlines. No tests for overlap with pretraining were possible.

## Reproduce the CPU comparison

Use the [native benchmark environment](field-benchmark.md) with Pythia 1.3.1 and [Lingua](language-study.md). Add `--benchmark` to the course preparation command above. Keep the model files and outputs outside public directories. A single local process at a time keeps peak memory lower.

```sh
set -e
umask 077
work=runtime/comparisons/writing
export PYTHONPATH="$PWD/runtime/comparisons/languages/tools"
export SPYRM_PYTHIA="$PWD/runtime/pythia/target/release/pythia"
python=runtime/venv/bin/python
"$python" -B scripts/writing_study.py align --pythia "$SPYRM_PYTHIA" --work "$work"
"$python" -B scripts/writing_study.py run --pythia "$SPYRM_PYTHIA" --work "$work" --engine spyrm
"$python" -B scripts/writing_study.py run --pythia "$SPYRM_PYTHIA" --work "$work" --engine pythia
"$python" -B scripts/writing_study.py report --work "$work"
```

The two trainers start from the same Qwen2.5-0.5B-Instruct weights. Both see the same prompts and replies, in the same input files apart from the encoding required by each trainer. Alignment checks every token and target mask for 84 records, including the end token. This gives 5,196 prompt tokens and 25,055 target tokens across training and validation. The largest pair uses 710 tokens before any final masked newline.

Each seed (42 and 91) uses one epoch, 36 optimizer updates, attention LoRA rank 8, scale 2, a learning rate of 0.00002, five warmup steps, no weight decay and a batch size of two. Each engine also generates a frozen baseline. All six runs decode greedily with a limit of 896 tokens. Test prompts reach the generator without answers or scoring checks. The two engines use their own execution paths. Numerical details, initializations and batching can differ.

The 24 held-out responses have 9,347 target tokens in total, including one end token per response. The longest reference is 804 tokens. The evaluator reads each complete reference. The training window of 768 tokens applies to the separate training and validation splits. The generation limit of 896 tokens applies to new drafts.

The score report compares token-weighted reference loss on the same decoder after checking the converted Pythia adapter on the first 24 tokens of three native predictions per seed. Lower loss indicates better prediction of those human references. It cannot establish that readers would prefer a draft. Intervals resample question IDs within each language 5,000 times with both seeds together.

## Continue all six adapters privately

Use an idle private snapshot and a [completed six-agent exam](field-benchmark.md). Point `--home` at the corresponding lab directory. If a snapshot has changed, use a fresh exam. The guard rejects cases that appeared in an agent’s training history.

```sh
set -e
umask 077
work=runtime/comparisons
export PYTHONPATH="$PWD/$work/languages/tools"
python=runtime/venv/bin/python
"$python" -B scripts/language_branch.py --writing runtime --exam runtime/crew-01 --out "$work/writing-branches" --plan
"$python" -B scripts/language_branch.py --writing runtime --exam runtime/crew-01 --out "$work/writing-branches"
```

The strict runner above requires every course request to be new. For a parent that already took one writing lesson, run the two commands with `scripts/writing_branch.py` instead. This continuation runner accepts only the exact four training slots for that member and visit as recorded in the saved checkpoint. It rejects any unaccounted overlap and always checks all 12 validation requests, 24 new exam prompts and all earlier exams. The input to the study hash includes the practice history and zero-based training indices for each member.

In the cycle 151 continuation, Mist repeated training rows 56–59, Zip 12–15 and Kip 68–71. Echo, Pip and Drift saw all 72 for the first time. These 12 repeat visits affect training exposure only. The matched CPU runs started from a fresh base.

Each child starts from its own frozen parent with a fresh optimizer and trains for 36 steps on the 72 requests. The order matches that agent's 18 blocks of four. This study isolates the new examples. Normal automatic visits interleave them with 96 other examples. Measure 24 unseen prompts before and after and recheck 16 earlier prompts in each of seven tasks. Only use `--keep-drafts` in a private workspace to retain plain text. None of these study adapters can replace a selected model.

## Read the diagnostics

- The language estimate comes from Lingua 2.1.1 in low-accuracy mode with a minimum relative distance of 0.10. Mixed-language text can be mislabeled. A match says nothing about correctness.
- Each prompt has two simple wording or structure checks in `scripts/writing_study.py`. One checks the coffee brand and another looks for outdoor vocabulary. One Indonesian task checks two narrative elements and three blank-line-separated paragraphs. The numbered-list checks only recognize explicit numbers. The checks can count a wrong answer that mentions a topic or miss a valid synonym. Even the 24 human references match only 43 of the 48 cues.
- The repetition flag counts repeated 12-character windows after normalization. The flag activates above 25% on at least 36 characters. Dialogue and repeated names can trigger it. The copy flag only detects a full normalized copy of the request.
- Read drafts blind to check voice, continuity, factual accuracy and whether a claim follows from its premises. No automatic score in this study rates literary quality. Two items in a language cannot establish fluency.

## Read the pairs without model labels

Run this outside any published directory. The output pages include original prompts and model text. Each page keeps votes offline and accepts only progress from that exact set. Its source contains the key. Review the full answers before revealing names.

```sh
python=runtime/venv/bin/python
work=runtime/comparisons
"$python" -B scripts/writing_review.py --runtime runtime --paired "$work/writing" --out "$work/writing-private.html"
# For the optional continuation study, include --keep-drafts in the training command first.
"$python" -B scripts/writing_review.py --runtime runtime --branches "$work/writing-branches" --round 0 --out "$work/practice-private.html"
```

The paired page uses 24 questions twice, once per training seed. The second page compares one agent before and after training on each question. Each agent gets four prompts per round, assigned from question identifiers alone. Rounds 0 through 5 cover every agent on every prompt. Identical answers and repeated pairs are set aside. Do not infer a ranking by pooling repeated questions as independent votes.

## Sources

Only identifiers, checks and preparation code ship in the source archive. The 108 pairs use seven [Dolly 15k](https://huggingface.co/datasets/databricks/databricks-dolly-15k) records from Databricks contributors (CC BY-SA 3.0), 20 [OpenAssistant 1](https://huggingface.co/datasets/OpenAssistant/oasst1) replies, 33 [OpenAssistant 2](https://huggingface.co/datasets/OpenAssistant/oasst2) replies from LAION and volunteers, and 48 [Aya](https://huggingface.co/datasets/CohereLabs/aya_dataset) examples from Cohere Labs and community contributors. The three latter dataset cards list Apache 2.0. The repository license covers Spyrm code. Source datasets and their contents have their own terms.

Dolly rows are context-free creative writing. OpenAssistant pairs link reviewed, non-deleted first-turn prompts to replies in the same language. Both posts must be marked non-synthetic. Three second-release rows are lower-ranked alternatives that passed the checks. Aya includes original annotations and revisions. Preparation removes surrounding whitespace and zero-width spaces. Human annotations may contain errors. The selection favors substantial answers and varied requests. Contributors were never profiled.
