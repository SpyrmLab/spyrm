# Train a generative adapter

Train SmolLM2-135M-Instruct to write completions from your examples. The model learns to predict successive tokens over its entire vocabulary. Use [the classifier lab](training.md) when you need to choose a destination from a fixed list.

## Choose the model and backend

The source lab supports [PyTorch and MLX](accelerators.md) for manual text adapter training. Use the device picker to select an installed backend. Select SmolLM2 135M for raw continuations or Qwen2.5 0.5B for instruction pairs. The latter can train on your own examples without setting up the separate language curriculum. Keep an untouched evaluation set. The selected model, backend and checkpoint guide later prediction and export.

To try an attention adapter in a browser, export the ZIP, open the matching GGUF from [Echo Library](library.md) and attach the ZIP. Quantization can change the result. Keep the original before comparing the two outputs. The automatic curriculum below still depends on the configured MLX lab.

## In the private lab

After [device setup](accelerators.md), start the service and open [Generative training](http://127.0.0.1:4937/generate.html). The starter task turns a boat color and dock number into a notice. It uses 48 training pairs and 12 validation pairs. Click **Train adapter** to fit the 30 attention layers. The chart uses white or dark ink for training and cyan for validation. The first validation point is the frozen model. When training finishes, the check mark identifies the epoch with lowest validation loss among trained epochs. The loss values and download refer to that checkpoint.

Try a fresh prompt. Under **Base vs. adapter**, click **Compare answers** to run both models on 24 unused combinations. Expand each response to inspect the target and both predictions. The comparison ignores surrounding whitespace. An exact match can penalize an equally good paraphrase.

For your own task, replace both editor tabs and the test cases in JSONL format. Use 8–128 training pairs, 2–32 validation pairs and 1–24 test pairs. Include a leading space where needed. The server checks for repeated normalized prompts across splits. It stores local prompt fingerprints to repeat that check after a restart. Only the prompts go to inference. The browser keeps the comparison in memory. Keep a separate private copy of your examples. The lab removes its temporary input files when the job ends. Restarting the browser resets the editors to the boat example.

A single prediction can request up to 1,024 new tokens. Evaluation divides a 3,072-token budget among the cases. A long answer can stop at the budget. The lab never silently truncates a training example. The trainer limits each microbatch to 1,024 padded input tokens. It combines gradients in proportion to supervised token counts and clips once per optimizer update. It recomputes activations for longer sequences to conserve memory.

## Structured answers

To train on short labels, name-and-desk pairs or fixed-format text, select MLX, choose the plain prompt format and try **Structured** with four epochs. Choose SmolLM2 135M for a smaller model or Qwen 0.5B when the Qwen files are installed. Each preset trains seven projections per layer. This uses more memory than the standard attention preset. The lab keeps these adapters in the private MLX workspace for local generation and comparison. Use the standard preset for Library and ZIP export. Existing runs and the automatic curriculum keep their own recipes.

The new order spreads examples across each epoch according to the first token where the expected answers vary. Each example still appears exactly once. This can help a rare pattern appear throughout training, but it can also reduce the score. Check the [recorded results on both prompt sets](transfer-results.md) before choosing a recipe. The preset selects the checkpoint with the lowest validation loss. That loss measures how well it predicted each next token on the validation rows. Measure whole-answer accuracy on fresh prompts.

The MLX CLI equivalent for SmolLM2 adds `--targets all --order balanced --layers 30 --rank 8 --scale 2 --epochs 4 --batch 4 --lr 0.0006 --warmup 4 --schedule cosine --select best`. For Qwen use its own base directory, 24 layers and 0.0002. Both use raw prompts. Resume with the same order. An older checkpoint uses `--order shuffle`.

### Restrict answers to a known list

Use this option only when each input is known to belong to exactly one class. The model **must pick a label even for an irrelevant message**. Leave it off for open-ended questions. Use a separate review step for unclear cases and inspect a sample of results before routing real requests.

The UI offers the option for a Structured run with 2–32 distinct short training answers, each appearing at least twice. It defaults off. Labels come only from the training examples. The server keeps eligible labels in memory until it restarts and writes a temporary local list during a restricted request. Predictions and both sides of the comparison use the same list. No label list travels with an adapter. Free generation remains available after restart.

With the MLX CLI, add `--labels labels.json` to a non-streaming greedy prediction. A file could contain `[" access"," billing"," delivery"," returns"]`. Match the spaces in your training data and allow enough tokens for the longest choice. Labels must be distinct plain text, up to 80 characters each. At each step the decoder considers only tokens that continue one of the possible answers. It can stop at a complete answer even if it also begins a longer one. The [separate label test](transfer-results.md#restricting-labels) measures invalid labels, wrong decisions and forced choices on unrelated messages.

## Automatic training

The steps below describe the three controlled SmolLM2 exercises. The optional [real-data course](field-lab.md) adds six shared tasks and a separate mixed adapter for each agent. It has different data, settings, review and continuation rules. Both courses use the same language schedule.

Install [Qwen and llama.cpp](agents.md) alongside MLX. Select **Enable agents** in Generative training. This private setting starts off on a fresh installation. The service remembers the choice across restarts. Close the browser at any time. The host must remain awake with the service running. **Pause agents** here cancels only generative experiments. The router has its own controls. Set `SPYRM_AUTONOMY=0` to disable both workers for the process.

The coordinator makes six separate constrained decisions through the same local Qwen weights. It sends aggregate history and allowed choices. It never sends manual examples. One experiment occupies one local slot. Model work runs outside the browser. Progress includes training steps, epochs and evaluation activity. A busy worker postpones a cycle by ten seconds. Until each task has run, there is a minute between successful cycles. Subsequent cycles start six hours after completion. Failed jobs retry after fifteen minutes.

1. Echo picks a least-visited task and an exact-match floor of 50% or 75%. The exercises cover five-part reports, two linked facts and notices in English, Spanish, French, German, Portuguese, Japanese, Korean, Chinese and Indonesian.
2. Pip chooses a more varied or compact set of generated examples. If the last challenger missed a new port, Pip adds 25% more examples from the current training split with a separate vocabulary of ports. The test names and answers stay outside training.
3. Mist chooses LoRA rank 8 or 16. Zip selects a peak learning rate of 0.0006 or 0.001. Drift chooses six or eight epochs and fits a fresh adapter from frozen SmolLM2 weights. The lab keeps the best validation epoch.
4. Kip selects extra spaces or CRLF for two probes. It also checks two examples with unfamiliar port names. It compares the challenger against the selected adapter for that task, or the frozen base on its first visit. Both receive identical prompts outside both models' training and validation sets. Answers are withheld.

Selection requires lower validation loss than the base, the chosen floor, no lost clean answers and no decrease in either probe count. At least one count must improve. A tie on all counts keeps the previous model. These repeated development checks can overfit the tasks. The [separate benchmark](challenge.md) uses a reserved set of names, fixed settings and independent models.

Open **Activity and results** to inspect the scores and choose a run. The controls can load a sample prompt for its task. The lab retains the latest 12 automatic runs, the most recent reviewed trial for each member and each field task, and every selected adapter. Older results can outlive their weight files. Manual runs remain untouched. Automatic training never publishes weights or reads the manual editors. See [API endpoints](api.md).

## Prepare your examples

Follow [MLX setup](mlx.md) for your platform. The commands below assume the project-local runtime and model. Training and prediction load local weights with network downloads disabled.

Create three UTF-8 files. Each line must be one JSON object with exactly the fields shown. Keep formatting consistent, including spaces at the start of a completion. The examples below illustrate the format. Use more data for a meaningful test.

`train.jsonl`

```json
{"prompt":"Rewrite as a short heading. Migrate the service.\nHeading:","completion":" Service migration"}
{"prompt":"Rewrite as a short heading. Recover the account.\nHeading:","completion":" Account recovery"}
{"prompt":"Rewrite as a short heading. Deliver the report.\nHeading:","completion":" Report delivery"}
{"prompt":"Rewrite as a short heading. Rotate the key.\nHeading:","completion":" Key rotation"}
```

`validation.jsonl`

```json
{"prompt":"Rewrite as a short heading. Upgrade the database.\nHeading:","completion":" Database upgrade"}
{"prompt":"Rewrite as a short heading. Replace the battery.\nHeading:","completion":" Battery replacement"}
```

`prompts.jsonl`

```json
{"prompt":"Rewrite as a short heading. Activate the device.\nHeading:"}
{"prompt":"Rewrite as a short heading. Install the package.\nHeading:"}
```

Use separate prompts for each split. Duplicate training or validation prompts are rejected after normalization. Keep your final evaluation private until the training choices are fixed. The CLI reads no evaluation prompts during fitting. A file can contain 1–4,096 lines up to 4 MB. Each field requires nonblank text up to 4,096 characters. Each example must fit in 1,024 tokens including its end token. Overlong examples are rejected.

## Fit and generate

Use a fresh output directory for every run. From the repository root run

```sh
runtime/venv/bin/python -B scripts/generate.py train \
  --base runtime/smollm --train train.jsonl --validation validation.jsonl \
  --out runs/headings --epochs 4 --batch 4 --seed 42

runtime/venv/bin/python -B scripts/generate.py predict \
  --base runtime/smollm --adapter runs/headings \
  --prompts prompts.jsonl --max-tokens 32
```

Remove `--adapter runs/headings` to measure the frozen base model. Predictions are greedy, stop at EOS or the token limit, and follow file order. An immediate EOS yields an empty string. The JSON Lines output includes `predictions` and emitted token counts. Review the text before using it.

## Training details

- Prompt and completion are encoded separately, preserving leading whitespace. The script appends one EOS token to the completion. By default there is no added beginning token. Use `--bos` consistently for experiments that require one. Prediction with an adapter reads this setting from its metadata.
- Each training row is an isolated causal sequence. The hidden state at the final prompt token predicts the first answer token. Only completion tokens and EOS contribute to cross-entropy. Right padding is excluded. Each epoch visits every training row once in a seeded order. Validation rows never produce gradient updates.
- The default adapter trains rank 8 query and value projections in the last eight layers with scale 2 and zero dropout. `--targets attn --layers 30 --rank 8 --scale 2` covers query, key, value and output projections across all layers. Scale is the effective multiplier, equivalent to alpha divided by rank.
- For a private [seven-projection experiment](all-projections.md), add `--targets all` to the MLX training command. It also adapts the gate, up and down projections in every selected layer, adding memory and compute. Keep these results in the local MLX workflow. The PyTorch and shared adapter formats support attention projections only.
- AdamW uses bias correction, gradient clipping at norm 1, a constant learning rate of 0.0006 and zero weight decay by default. Set `--lr`, `--weight-decay`, `--schedule cosine` and `--warmup` as needed. Warmup is measured in optimizer steps. Cosine decay approaches 10% of the peak rate.
- Both commands default to `--device gpu` on macOS and `--device cpu` on Linux. The CPU option converts the base to float32. On a Mac, MLX can require access to Metal even for CPU work. Run both fitting and generation on the same backend when comparing results.
- The start event records the initial validation loss. Each progress event reports token-weighted training and validation losses in natural log units. Lower is better. `--select best` keeps the lowest validation loss among trained epochs. `--select last` keeps the final epoch. The final event identifies the selected epoch and the best trained epoch separately. Compare against the initial loss before adopting any adapter. Loss alone does not measure response quality. Memory is the peak tracked by MLX in bytes. The elapsed time is measured inside the script.
- A fixed seed controls initialization and shuffling. Precision, backend, hardware and library versions may change numerical results. Record the command, input file hashes and software versions with benchmark results. Equal numbers of optimizer steps can cover different token counts when comparing other engines.

## Continue training and share a checkpoint

To continue from the chosen epoch, repeat the training command with the same input files, seed, beginning-token setting and LoRA configuration. Add `--resume runs/headings` and change `--out` to a new path. The epoch count specifies additional epochs. Resume restores the saved weights and optimizer moments. A new learning-rate schedule starts for the additional steps. The initial validation loss now belongs to the resumed adapter.

Keep `state/` private. It contains optimizer tensors and hashes of the input files. For inference, copy only `adapters.safetensors`, `adapter_config.json` and `generative.json` into the same folder. Use the matching external base model. The metadata identifies base and adapter files by SHA-256 and excludes sample text and file paths. Checksums detect mismatches, while the origin of an adapter still requires review. Training can cause a model to memorize examples. Treat adapters trained on sensitive data as private.
