# Can Echo point to the answer?

A small, paired reading test on December 30, 2026. We asked 72 questions, then asked each one again after removing the source of the answer. A useful reader should point to an answer when the evidence exists and keep quiet when it is missing.

| Method | Answered with a citation | Contains answer and cites evidence | Exact answer and cites evidence | Answered after removal ↓ |
| --- | ---: | ---: | ---: | ---: |
| Spyrm 0.27 · Qwen | 52 | 35 | 31 | 29 |
| Pythia 1.9.0 · native ask | 64 | 33 | 9 | 49 |
| Pythia 1.9.0 · shared prompt | 56 | 35 | 29 | 36 |
| Spyrm 0.28 · Qwen | 57 | 37 | 32 | 33 |
| Spyrm 0.28 · Echo phrase reader | 52 | 38 | 33 | 4 |

Each column has 72 opportunities. The last column counts nonempty answers with citations on the removal controls. A refusal with no cited answer counts as a successful hold. This score can miss an uncited wrong claim or penalize a cited refusal. The controls also cannot exclude every remaining paraphrase. We do not use this column as a general hallucination rate.

The biggest change is the drop in replies on controls with the [optional phrase reader](library.md#read-a-phrase-locally). It still returned only 33 fully correct, supported answers out of 72. Generative Qwen gained one exact answer over 0.27 but replied on four more controls. The stricter reader is most appropriate for a name, date or short fact. For explanations, use Qwen and read each citation.

## What the engines saw

- We used the same Qwen2.5-0.5B-Instruct weights for all four generative paths on CPU. The [record](document-check.json) includes the checkpoint digest. We asked for greedy decoding with a limit of 128 tokens. Runtime numerics can differ.
- [Pythia 1.9.0](https://github.com/PythiaLearning/pythia/releases/tag/v1.9.0) ran its own `ask --show` on the text files. Its retrieval, prompt, displayed answers and citations are its own. One Indonesian request exited with code 101 and stayed in the denominator as a failed turn. Longer answers can contain the reference even if they fail exact match.
- The shared comparison used **identical prompts** with the top two Spyrm excerpts of up to 460 characters each. We ran Pythia `generate` and Spyrm MLX CPU, then used the same Spyrm citation checks. This isolates the generation paths better than comparing different file search interfaces. The older [0.27 control](document-27.json) used that version's own retrieval, prompt and checks on these same questions.
- The extractive path uses a different model, [mDeBERTa SQuAD2](https://huggingface.co/timpal0l/mdeberta-v3-base-squad2), in PyTorch on CPU. It scores up to four original excerpts of 520 characters. It must select a literal phrase of at most 48 tokens and 180 characters, pass the no-answer threshold and match the cited passage. It cannot write a free-form reply.

| Exact answers with evidence | English /24 | Indonesian /24 | Korean /24 |
| --- | ---: | ---: | ---: |
| Pythia ask | 5 | 4 | 0 |
| Pythia shared prompt | 13 | 7 | 9 |
| Spyrm Qwen | 15 | 7 | 10 |
| Echo phrase reader | 11 | 12 | 10 |

Spyrm Qwen got more English answers exactly right than the phrase reader. A paired bootstrap with 10,000 draws, stratified by language, gives an exact-match difference of +4.17 percentage points for Spyrm Qwen versus Pythia with the shared prompt (95% interval 0 to +9.72). The phrase reader versus 0.27 gave +2.78 points for exact answers (−9.72 to +15.28) and −34.72 points for replies on controls (−45.83 to −23.61). These intervals describe sensitivity to these few questions. They do not establish a universal winner.

## How to check a result

We use the [TyDi QA secondary task](https://github.com/google-research-datasets/tydiqa) validation split. Within each language, the search index has ten text files. Each contains distinct paragraphs assigned by source hash. All paragraphs in that language can act as distractors. The 24 test questions per language come from the evaluation partition of the [retrieval study](retrieval.md). We excluded previous reading selections by normalized title, source text and question. The [split code](../scripts/document_check.py) excludes the first 112 selections per language and another 24 distinct articles per language before selecting this sample.

For each control, remove the source paragraph and every paragraph containing any normalized annotated answer as a substring. The reader sees only the question and eligible text. This is a change to the corpus, so the highest-ranked passages can change. These controls differ from naturally unanswerable questions.

For exact match, normalize Unicode with NFKC, case-fold, collapse whitespace and allow a final period or question or exclamation mark. The containment score permits a longer response and uses ASCII letter and digit boundaries. Both supported scores require an excerpt from the correct file with an annotated answer. A different paragraph in that file could also mention that answer. Native scoring separates the answer from the `From` footer, warnings and shown excerpts. A search trace labeled `It looked in` supplies no citation. Data files contain hashes and Boolean outcomes only.

## How Echo decides to abstain

The [calibration](reader-calibration.json) used 270 **training-split** questions and 270 corresponding removal controls after excluding validation examples. We tried 45 settings. We required at least 96% of the baseline supported exact count, then minimized control replies. At a start-plus-end logit margin of 3 over the null position and zero rank penalty, supported exact answers went from 129 to 124 and control replies fell from 59 to 41. This margin is a score difference, never a probability. The test was run during development and has been inspected. Use a fresh evaluation before making deployment claims.

## Reproduce

From the source root, recompute the saved summaries and paired intervals offline with Python 3.12+.

```sh
python3 -B scripts/document_check.py
python3 -B scripts/document_delta.py
```

For a full rerun on Apple silicon, install the [MLX environment](mlx.md), PyTorch, `scripts/torch-requirements.txt`, `pyarrow==22.0.0` and the [pinned reader](library.md#read-a-phrase-locally) in a compatible environment with Node.js 22+. Provide a separately verified Pythia 1.9.0 executable and the Qwen2.5 0.5B base from the [hardware guide](accelerators.md). Download the two [pinned Parquet files](https://huggingface.co/datasets/google-research-datasets/tydiqa/tree/da78f23f9119363459acbaf46bf89426ff26c259/secondary_task) as `tydi-train.parquet` and `tydi-validation.parquet` outside the source folder.

```sh
data=/path/to/tydi
out="$(mktemp -d)"
python -B scripts/calibrate_reader.py --data "$data" --reader runtime/mdeberta > "$out/calibration.json"
python -B scripts/document_check.py --data "$data" --reader runtime/mdeberta \
  --base runtime/qwen2.5 --pythia /path/to/pythia > "$out/document-check.json"
diff -u docs/document-check.json "$out/document-check.json"
```

The rerun measures the current four paths. The historical control records the 0.27 file hashes. Question selection, preprocessing and scoring are available in the [Python runner](../scripts/document_check.py) and [Library bridge](../scripts/document_check.mjs). Do not send private user files to an evaluation command. The command-line tools can log inputs.
