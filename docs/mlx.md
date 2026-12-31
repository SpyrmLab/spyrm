# Optional local MLX training

The standard [CPU lab](training.md) requires only Node.js. On Apple Silicon or Linux x86-64, Spyrm can also train low-rank adapters on the open [SmolLM2-135M-Instruct model](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/tree/12fd25f77366fa6b3b4b768ec3050bf629380bac). The adapter learns to route short messages among a fixed set of labels. Echo’s chat feature uses a separate, unmodified language model.

## Setup

For writing and reasoning, complete these steps first, then install the [language lessons](field-lab.md). The visitor server and standard CPU classifier run without Python.

### Apple Silicon

Use the repository root as your working directory. You need Node.js 22 or newer, a working Python 3 to run the bootstrap, [uv](https://docs.astral.sh/uv/) on your PATH, and macOS with native arm64 wheels for the pinned MLX and Metal packages. The development machine used macOS 27 on Apple Silicon. Older macOS versions may lack compatible wheels. You can still train CPU models with `npm start`.

The following installation is optional. Running `--install` explicitly requests network access. It creates a local virtual environment, asks uv for CPython 3.12.13 if needed, installs version-pinned packages including `mlx-lm==0.32.2`, and downloads about 272 MB of public model files plus the Python packages. The standard library downloader checks file lengths and SHA-256 hashes before accepting each file. Existing model files must match the pinned revision.

```sh
python3 scripts/setup-mlx.py --install
python3 scripts/setup-mlx.py --verify
```

### Linux x86-64

Use a non-root account with Python 3.12, the venv module, pip and a trusted TLS certificate store. Run the same two commands with `python3.12`. The installer creates a local virtual environment with venv and uses pip. The pinned CPU build of MLX has no Metal dependency. If the Python or platform wheels are unavailable, the Node classifier remains available.

For a memory-constrained CPU host, the private test used the following settings. Set the last variable only on hosts that supply the indicated trusted OpenBLAS library.

```sh
export SPYRM_LOW_MEMORY=1 OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2
test ! -f /usr/lib/x86_64-linux-gnu/libopenblas.so.0 || export SPYRM_CPU_BLAS=openblas
```

Limit CPU, memory and disk use at the service level. Test a complete cycle in a separate workspace before enabling scheduled work. Check throughput, free disk and peak memory while the classifier is active. Long answer generation and scoring can occupy the CPU for minutes.

### Verify either installation

The project-local files live under the ignored `runtime/venv/` and `runtime/smollm/` directories. On macOS, uv may also use its normal Python installation and cache locations. The standalone `--verify` command is offline. It checks Python 3.12, [package versions](../scripts/mlx-requirements.txt) and all eight model files against the [manifest](../scripts/setup-mlx.py). It does not train, download, or test GPU execution.

The server automatically detects the installed environment and weights at those two paths on the next start. To use the command-line adapter examples too, set these paths in your shell.

```sh
export SPYRM_PYTHON="$PWD/runtime/venv/bin/python"
export SPYRM_BASE="$PWD/runtime/smollm"
npm start
```

With an existing installation, set both variables to your trusted Python executable and the matching local model directory. Run the offline verification command with those variables set. The installer always targets the project's `runtime/` directory. A mismatch can indicate an incomplete download or a different checkpoint. Preserve your existing files and install from a clean checkout if needed.

## Run an experiment

1. In the lab, choose **Tool router**, then **LoRA** and a short run such as four epochs. The web worker accepts 1–12 epochs, up to 2,500 examples in total, and at most 12 trained labels. Use short, distinct labels and short messages.
2. Follow the batch and epoch updates. The adapter runs locally, with a 15-minute worker timeout. Stop a slow run and try fewer examples or epochs if needed.
3. Compare the held-out routes with the frozen base model. Both models select their own review thresholds using validation rows. Check false accepts among unrelated messages as well as overall accuracy. A smaller CPU classifier may work better on a particular dataset.
4. Test new messages in the lab. To change the labels or examples, start another LoRA run. Single-message corrections, undo and standalone HTML exports belong to the CPU models.
5. Export the adapter ZIP and keep your copy of the base model. A report download may include the exact test messages. Treat it and the learned adapter as private.

## Reuse the adapter

Extract your own trusted adapter ZIP into a fresh directory, for example `runs/lesson`. The extracted directory must contain `router.json`, `adapters.safetensors` and `adapter_config.json`. In the same shell as the setup commands, run the checked-out adapter script against those files.

```sh
printf '%s\n' '{"texts":["Is the API down right now?","Where is the changelog?"]}' | \
  "$SPYRM_PYTHON" scripts/adapter.py predict "$SPYRM_BASE" runs/lesson
```

The process reads one JSON object from standard input and emits newline-delimited JSON events. A `done` event contains each predicted label and the review decision. Keep `router.json` with the adapter to preserve the sorted label order and threshold.

The export also contains a PEFT-formatted version in `peft/`. The low-rank matrices are transposed into the PyTorch layout with rank 8 and alpha 16. To reproduce routing in another runtime, use the same adapter parameters on the pinned base model, its tokenizer, the prompt in [adapter.py](../scripts/adapter.py), and the final-token logits restricted to the allowed letters. Free-form generation uses a different output distribution. Conversion alone does not establish numerical parity in another framework. Base model weights are outside this archive.

## How it works

- Spyrm associates each sorted label with one token from A through L. It computes the final hidden state and scores only the allowed tokens through SmolLM2's tied embedding matrix. The reported scores are relative preferences among these choices. The `oos` result is a review decision applied after the softmax.
- The prompt has a 256-token budget including the category menu and answer suffix. Long messages can be truncated. Keep labels short to leave room for the message. A character can require several tokens.
- Spyrm freezes the base weights and trains query and value projections in the final eight layers using rank-8 LoRA, scale 2, zero dropout, AdamW at learning rate 0.0006 and batches of eight. It selects the checkpoint with highest validation accuracy, then reports held-out results. The CPU trainer has a separate selection objective.
- The fixed revision uses a 30-layer Llama architecture with tied embeddings. Arbitrary checkpoints, quantized GGUF files and models with different tokenizers cannot be substituted for this base.
- Runs use a seeded shuffle and an MLX seed. Exact floating-point agreement across hardware and library versions is not guaranteed. Review the data and predictions before operational use.

## Optional Qwen teacher

You can supply your own local Qwen3.5 GGUF file for Echo, experiment planning and the CPU mentor. Put a compatible `llama-completion` executable from llama.cpp on your PATH. Spyrm looks for `runtime/qwen3.5.gguf` by default. The environment variable below lets you specify a different location. Setting the teacher variable to an empty string disables discovery.

```sh
export SPYRM_TEACHER="$PWD/runtime/qwen3.5.gguf"
npm start
```

The Qwen teacher uses the local executable with offline mode. Without it, the configured SmolLM2 base can handle Echo chat. With neither configured, the CPU router still trains independently. The mentor uses one missed validation example to request up to three new paraphrases for a CPU run. Spyrm checks them for duplicates and accepts a correction only if validation improves without regressions. Treat this as adaptive reuse of validation data and inspect the separate test results. Chat responses can be wrong and cannot trigger actions.

## Files and licenses

Spyrm code is MIT licensed. The pinned model repository lists Apache 2.0. Check the individual licenses of the base weights, teacher, packages and datasets before redistribution. The source archive excludes the locally installed models, private run files and Python environment. Keep custom model files in the ignored runtime directory, outside any source or public asset directories.
