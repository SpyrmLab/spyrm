# Short answers on CPU · December 30, 2026

On one Mac, [Pythia 1.9.0](https://github.com/PythiaLearning/pythia/releases/tag/v1.9.0) and Spyrm 0.28.0 trained on the same three sets of examples. Spyrm got **179 exact matches** and Pythia **149** across 216 attempts. This is 72 different prompts repeated across three seeds. The small test sets give us much less information than 216 independent questions would.

| Task and engine | Seed 42 | Seed 91 | Seed 137 | Exact | Median train |
| --- | ---: | ---: | ---: | ---: | ---: |
| Tickets · Spyrm | 17 | 18 | 18 | 53/72 | 6.574 s |
| Tickets · Pythia | 13 | 10 | 9 | 32/72 | 9.696 s |
| Travel · Spyrm | 17 | 18 | 19 | 54/72 | 8.426 s |
| Travel · Pythia | 16 | 13 | 16 | 45/72 | 12.898 s |
| Notices · Spyrm | 24 | 24 | 24 | 72/72 | 7.251 s |
| Notices · Pythia | 24 | 24 | 24 | 72/72 | 10.668 s |

## A closer look

- **Tickets** require a desk and the customer's name. On seed 42, Ben's expired verification code went to billing in Spyrm. Pythia correctly sent it to access.
- **Travel** expects an exact category. With seed 42, a carry-on size question produced `carry_on_bags` from Spyrm. The expected label was `carry_on`. A downstream lookup can fail on a plausible substitute.
- **Notices** test short sentences with fixed wording. A perfect result on these 24 prompts says little about writing a new story.

| Paired outcomes | Both correct | Spyrm only | Pythia only | Neither |
| --- | ---: | ---: | ---: | ---: |
| Tickets | 29 | 24 | 3 | 16 |
| Travel | 41 | 13 | 4 | 14 |
| Notices | 72 | 0 | 0 | 0 |

Inspect [all predictions and training times](../public/cpu-check.json). Resampling whole prompts with their three seeds gives wide intervals, especially for travel. The [training comparison](training-speed.md) holds the release and device differences apart.

## Method and limitations

One Apple silicon Mac running macOS 27.2.1 used the native CPU paths. Both systems started from [SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/tree/12fd25f77366fa6b3b4b768ec3050bf629380bac). We trained 18 adapters from scratch. The archive and binary digests of the official Pythia Apple silicon CLI, checkpoint hash, fixture hashes, training times and individual replies are in the JSON file. The benchmark uses the release CLI directly. The comparison program is distributed separately.

The three fixtures come from the [previous short study](benchmark.md). Each has 48 training examples, 12 validation examples and 24 held-out prompts. The ticket and announcement generators are synthetic. Travel samples eight categories from the [CLINC150 subset](training.md), Larson et al. (2019), [CC BY 3.0](../datasets/CLINC-LICENSE.txt). The prompts have appeared in earlier public-facing materials. They are useful for regression testing, with limited evidence of performance on unseen tasks.

Both commands use rank 8 attention LoRA, scale 2, batch size 4, 48 updates, a peak rate of 0.0006, four warmup steps and no weight decay. The Spyrm command receives separate example files. Pythia receives the same ordered training and validation rows together and reserves 20% for validation. Its window lengths are 24 tokens for tickets and notices and 48 for travel. Sampling, arithmetic, token coverage and decoding implementations can differ between engines. Decoding requests greedy output with up to 12 new tokens. Scoring trims only surrounding whitespace.

Training time covers the training command, including loading the model, validation and saving. Separate test generation is excluded. Commands ran sequentially while other processes were active. We rotated the engine order between seeds and tasks. The time values describe this host and workload. They do not establish performance on other GPUs, longer sequences or larger models. See the [separate Metal check](accelerators.md#measured-metal-results) and the [document experiment](document-check.md).

## Reproduce

To validate the saved results without downloading a model, run `python3 -B scripts/cpu_check.py`. It reconstructs the fixtures, checks their hashes and recalculates every score. On the visitor download page, select a task, switch seeds and move through the original responses.

To rerun training, use a fresh checkout with the [MLX environment](mlx.md), SmolLM2 and a separately verified Pythia CLI. The measured archive was `pythia-v1.9.0-aarch64-apple-darwin.tar.gz`. Check its SHA-256 against the [release](https://github.com/PythiaLearning/pythia/releases/tag/v1.9.0) and the JSON record. Put the executable at `runtime/pythia-1.9.0/pythia`. Run from the project root.

```sh
set -eu
work="$(mktemp -d)"
for task in tickets notice travel
do
  for engine in spyrm pythia
  do
    runtime/venv/bin/python -B scripts/benchmark.py "$engine" \
      --task "$task" --device cpu --work "$work/$task" \
      --base runtime/smollm --pythia runtime/pythia-1.9.0/pythia \
      --pythia-version 1.9.0 --seeds 42 91 137
  done
done
python3 -B scripts/cpu_check.py "$work" > "$work/replay.json"
```

Use the new outputs for your own comparison. The collector omits the original date and executable identifiers for a local replay. Verify your actual binary and record the date, host and build if you share a rerun. Keep the work directory private. It can contain machine paths, model files and logs.
