# A nine-language writing study

Can a small model stay in the requested language without repeating itself? Can a lesson in that language change performance on earlier tasks? Three experiments cover different parts of these questions. They keep user text, trial weights and predictions off the website. None of them automatically installs a model.

## What the study uses

The source is the [Aya Dataset](https://huggingface.co/datasets/CohereLabs/aya_dataset) from the Aya community and Cohere Labs, released under Apache 2.0. See [Singh et al., The Aya Dataset](https://arxiv.org/abs/2402.06619). Only four fields from its training shard are read. The code does not read contributor identifiers or join demographic tables. This repository includes the zero-based row positions and checksums. The text stays in your private work directory.

This is a small, curated Spyrm study. It cannot stand in for the full Aya evaluation or measure native-level fluency. We screened for length, duplicates, obvious sensitive material, broken text and translation requests, favored original contributions and writing prompts, then reviewed candidates before running the models. The final sample contains 301 original annotations and 59 re-annotations. We stripped surrounding whitespace and zero-width spaces. Source labels and human answers can be wrong. Pretraining overlap is unknown.

Each language contributes 40 different examples. The selection includes English, Spanish, French, German, Portuguese, Japanese, Korean, Chinese and Indonesian. Each group of nine rows contains one example per language. Held-out prompts have distinct keys and normalized text. The study uses 216 training pairs, 36 validation pairs and 108 questions reserved for evaluation. The same question always stays in the same split across agents, engines and seeds.

## Prepare the files privately

Follow the [private benchmark setup](field-benchmark.md#prepare-a-private-checkout) first. Use the base model in `runtime/qwen2.5` and a Python 3.12 MLX environment. The following commands install the offline language detector in a separate folder and fetch only the pinned training shard. The builder checks the exact size and SHA-256 of the input before reading it, then checks the generated course. Keep private data outside any web server.

```sh
set -e
umask 077
work="$PWD/runtime/comparisons/languages"
mkdir -p "$work"
uv pip install --python runtime/venv/bin/python --target "$work/tools" lingua-language-detector==2.1.1
export PYTHONPATH="$work/tools"
url=$(runtime/venv/bin/python -B -c 'from scripts.language_data import URL; print(URL)')
curl --fail --location "$url" --output "$work/train.parquet"
uv run --no-project --python 3.12 --with pyarrow==22.0.0 python -B scripts/language_data.py \
  "$work/train.parquet" "$work/course.json"
```

## Experiment A · CPU comparison

The two engines start with the same frozen Qwen2.5-0.5B-Instruct model. Both fit rank-eight, all-attention adapters across 24 layers with batch size two, five warmup steps and a peak learning rate of 0.00004. Each fit takes 108 updates over one epoch. The Pythia sequence window is 352 tokens. No example exceeds 286 tokens. The two training encoders must agree on all 17,041 prompt and 20,770 supervised answer tokens. Both generate greedily up to 256 tokens. Each engine generates 108 answers with the untouched base and another 108 for each of two independent fits, seeds 42 and 91. The full comparison therefore contains 648 answers to 108 distinct questions.

```sh
export RAYON_NUM_THREADS=2 VECLIB_MAXIMUM_THREADS=2 TOKENIZERS_PARALLELISM=false
language_study() {
  runtime/venv/bin/python -B scripts/language_study.py --course "$work/course.json" \
    --pythia "$SPYRM_PYTHIA" --work "$work/paired" "$@"
}
language_study align
language_study run --engine spyrm
language_study run --engine pythia
language_study report
```

Open `$work/paired/languages.json`. Each model generates with its own native engine. Only after generation does a common scorer measure the negative log likelihood (NLL) of the human reference. It checks a converted Pythia adapter against the first 24 generated tokens of three native responses. The report shows how often the two untouched baselines produced identical answers. Paired differences are Spyrm minus Pythia, averaged over both seeds. The 95% intervals resample questions within each language 5,000 times and keep both seeds together. An interval that crosses zero leaves the direction uncertain. This analysis does not capture uncertainty across other training sets or more seeds.

## Experiment B · Continue six agents

Start with the same private snapshot used for the [six-agent exam](field-benchmark.md). Keep the checkpoint files and complete exam cache intact. Run when the host is idle. The optional `--plan` reads and verifies a supplied exam without optimizing weights. Without `--exam` it can preview the data and checkpoints before the original exam has run.

```sh
language_branch() {
  runtime/venv/bin/python -B scripts/language_branch.py --course "$work/course.json" \
    --home "${SPYRM_HOME:-.spyrm}" --exam runtime/crew-01 --out "$work/branches" "$@"
}
language_branch --plan
language_branch
```

Set `SPYRM_HOME` to your private snapshot folder and replace the example exam directory if needed. Use the same device as the exam. Each branch begins from the selected personal adapter, or the most recent trial when an agent has no selected model. A fresh optimizer takes 72 steps at a peak rate of 0.00002 with seed 42. Each agent receives 16 training examples per language. The starting block advances by four per agent, wrapping after 24. Every one of the 216 training rows appears in four branches. All six use the same 36 validation rows.

The script compares 108 held-out answers before and after each continuation. It also checks 16 evenly spaced questions from each of seven prior tasks using the original exam settings. The reading sample includes four questions from each of four sources or question types. Original responses come from the matching, verified local exam cache. The script writes fresh adapters, private measurements and `report.json` to a separate directory. It never changes the original agent selections. A test result must never choose which trial to install.

## Read the signals together

- Lower reference NLL means the model gives more probability to one human answer. Many other answers may be good. The mean is weighted by answer tokens, including the end marker.
- `matched` counts responses where [Lingua 2.1.1](https://pypi.org/project/lingua-language-detector/2.1.1/) detected the source language. It considers all available languages in low-accuracy mode with a minimum relative distance of 0.10. Responses with fewer than 15 letters and detector abstentions count as unknown. Short answers, shared scripts, quotations and code switching can confuse the detector. The matched rate uses all responses, including unknowns. The CPU study also checks the human references.
- `loop` flags responses with at least 36 normalized characters where more than a quarter of the overlapping 12-character sequences repeat. Ordinary lists and refrains can trigger this check. `copy` flags a normalized echo of the question.
- A response that passes all of these checks can still be inaccurate, off topic or poorly written. Review the private answers with readers fluent in the relevant languages before making a quality claim. The six branches share questions, so pooling the counts as independent observations would overstate the sample size.


## Experiment C · Replay Studio writing settings

This follow-up was designed after seeing repetition in the native runs. Treat its results as exploratory. It measures changes to decoding on the same 108 questions. Leave Experiment A and its private checkpoints in place. Use one device across all runs. The Pythia leg requires the conversion checks in the native report to have passed.

```sh
language_decode() {
  runtime/venv/bin/python -B scripts/language_decode.py --course "$work/course.json" \
    --work "$work/paired" --out "$work/replay" --device gpu "$@"
}
language_decode plan
language_decode run --engine base
language_decode run --engine spyrm
language_decode run --engine pythia
language_decode report
```

All five checkpoints run in MLX with a limit of 256 tokens. First generate greedily, then use the Studio prose sampler and repetition controls, then add the optional Auto language hint. Each sampled answer resets the random seed to 42. Auto reads the question text alone. An ambiguous prompt reuses its prose output, including any failure. The shared starting weights run once. A difference from the native CPU results can also reflect floating point behavior and the sampling method.

Open `$work/replay/report.json`. The six counts include the language, unknown, loop and copy checks above. `capped` counts answers that reach the token limit. `clean` counts responses that match the language with no loop, copy or cap flag. This measure does not assess meaning, fluency or accuracy. Differences compare the second setting with the first on the same checkpoint. Intervals use 5,000 paired resamples within language after averaging over training seeds. Each prompt contributes one observation, including when Auto abstains. These results never change the official native comparison.
