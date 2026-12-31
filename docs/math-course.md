# Test how worked solutions affect arithmetic

This optional experiment uses [GSM8K](https://github.com/openai/grade-school-math/tree/3101c7d5072418e28b9008a6636bde82a006892c) to compare two ways of presenting the same training problems. It has a separate question set from the [five visitor studies](field-benchmark.md). No result from this run selects a checkpoint in the automatic lab.

## What the two models see

The prompt format, question order and frozen Qwen2.5-0.5B-Instruct weights stay fixed. In `words` the answer includes the human explanation and final value. In `equations` it includes the original annotated calculations, one per line, and the original final value. The training process gets the worked solutions. The prediction process gets only the question, system instruction and adapter path.

- Each format uses the same 1,024 new training questions and 64 validation questions. There are 3,066 annotated operations in the training split. Each selected answer contains two to seven annotations. We check each binary equality as a rational expression and require the last result to match the recorded answer. A correct equation may still encode the wrong interpretation.
- The two formats use 90,702 prompt tokens each. The explanatory answers use 81,252 target tokens and the equations use 32,891 including end markers. Matching prompts, examples and updates does not match the amount of target text.
- The models use 512 CPU updates, batch two, one epoch, rank eight, alpha 16, all attention projections across 24 layers, a cosine schedule, five warmup steps, zero weight decay and a peak rate of 0.00007. The native Pythia chat encoder must agree on every token and supervised position before fitting.
- A 96-question development sample from the training file stays out of these updates and the final exam. The final 128 questions come from the official test file. Their selection uses no filter for equation correctness. IDs and normalized prompts are checked against all previous splits. `scripts/step_data.py` fixes checksums for both formats and the additional test.
- Each native engine also runs its frozen model and the two existing Transfer math checkpoints (`short`). Those controls used 128 different training questions, 128 updates, two epochs and a different rate. Their scores describe a different recipe. Only the comparison between `words` and `equations` isolates the response presentation and its associated length.

## Reproduce

First [install the pinned inputs and CPU CLI](field-benchmark.md#prepare-a-private-checkout), then run `npm run compare -- transfer`. Pass the directory containing its `math` subfolder as `--transfer`. Use a private folder for the new outputs. The following example assumes the standard runtime paths. It can run for hours.

```sh
set -e
umask 077
export VECLIB_MAXIMUM_THREADS=3 RAYON_NUM_THREADS=3
study() {
  runtime/venv/bin/python -B scripts/steps_study.py \
    --transfer runtime/comparisons/transfer/work \
    --work runtime/comparisons/intensive \
    --pythia "$SPYRM_PYTHIA" "$@"
}
study align
for engine in spyrm pythia
do
  study predict --label frozen --engine "$engine" --seed 0
  for seed in 42 91
  do
    study predict --label short --engine "$engine" --seed "$seed"
    for label in words equations
    do
      study fit --label "$label" --engine "$engine" --seed "$seed"
      study predict --label "$label" --engine "$engine" --seed "$seed"
    done
  done
done
study report --out runtime/comparisons/intensive/report.json
```

The report contains 1,792 predictions across 14 evaluations, with a limit of 384 tokens per answer. It retains keys and hashes instead of answer text. The four short adapters also appear in Transfer. Count only eight new adapters. The two frozen outputs are checked for equality.

Read the `number` score first. It compares the last number against the reference and can credit an answer that uses faulty reasoning. The `exact` score additionally requires the requested `####` ending. Inspect mistakes before using an answer. Between-engine differences subtract Pythia from Spyrm. Within-engine differences subtract the named reference from the candidate. Both resample 128 complete question clusters 5,000 times, keeping the two seeds together. The intervals describe sensitivity to this question sample, without accounting for every source of training variability.
