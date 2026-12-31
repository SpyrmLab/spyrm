# Spyrm Compute

Train a LoRA adapter on your own machine or send the same job to a trusted GPU worker over SSH. Run the commands from the source tree with Node.js 22 or later. Only the training machine needs Python, model weights and an accelerator runtime.

The [example job](../compute/example.json) teaches a SmolLM2 135M adapter to route support requests to Billing or Shipping. It reserves two messages for validation. The ten rows exercise the whole workflow. Use a larger, separate test set to judge quality.

## From a browser lesson to a measured result

In [Studio](https://spyrmlab.github.io/spyrm/studio.html#compute), choose **Use Arena split** to load the current lesson. The preset lists allowed labels in every prompt, uses Qwen2.5 0.5B Instruct and trains for four epochs. It takes only the training and in-scope validation messages. Edited predictions and correction memory stay with the classifier. Select the device that exists on your worker, save the job and inspect the prompts before running it.

We tried a one-epoch SmolLM2 job first, using the bare message and a team prompt. Its validation loss fell from 15.01 to 4.53, yet the base and adapted model each returned zero exact labels on the 24 Arena test messages. We changed the prompt to list the allowed labels. With four epochs, SmolLM2 scored 18/24 on **validation** and Qwen scored 22/24. We kept Qwen and evaluated that recipe on a separate set.

| Original [support inbox](../datasets/inbox.json) test split | Qwen base | Qwen adapter |
| --- | ---: | ---: |
| Correct label on 32 in-scope messages | 21 | 29 |
| Returned a known label on 16 unrelated messages, lower is better | 16 | 8 |

The second row counts exact known labels only. Other replies can be malformed. There is no trained reject label in this job. A person should check these decisions. This small English routing exercise does not measure open-ended writing.

To reproduce on Apple silicon with the [MLX environment](mlx.md) and [Qwen checkpoint](field-lab.md), run `node scripts/compute-inbox.mjs`. It trains the same Studio job on 72 rows and selects a checkpoint on 24 validation rows. It checks the archive and evaluates both models with greedy decoding limited to eight tokens, trimming outer whitespace before exact comparison. It removes its temporary files on exit. On our run, epoch 4 of 4 won after 144 updates. The job digest was `40f24e10fe9c2cefcb38443aead152cff751d262c830ac459489739ed6d4e1e1`. Validation loss went from 0.3375 to 0.1142. Hardware and runtime versions can affect training.

## Check a job

```sh
node compute/cli.mjs check compute/example.json
```

This checks the format and prints a SHA-256 job digest, model, device, epochs and row counts. It runs offline without Python or weights. The browser builder and CLI use [the same validation and field order](../public/compute-job.mjs). The digest covers the compact UTF-8 JSON, including spaces inside prompts and completions.

| Field | Accepted value |
| --- | --- |
| `schema` | `spyrm-compute-v1` |
| `model` | `smollm` for raw prompts, or `qwen` for Qwen2.5 0.5B Instruct with the Studio chat template |
| `device` | `torch-cuda`, `torch-rocm`, `torch-xpu`, `torch-mps`, `torch-cpu`, `mlx-gpu` or `mlx-cpu` |
| `epochs` | Integer from 1 through 8 |
| `train` | 8–128 distinct examples |
| `validation` | 2–32 additional examples reserved for checkpoint selection |

Each row contains exactly two strings, `prompt` and `completion`. Both must contain visible text and fit in 4,096 UTF-16 code units. Keep prompts distinct across both splits, including case, Unicode compatibility and whitespace variants. Omit chat delimiters and end tokens. Allow 108 code units for Qwen’s chat template. A job is limited to 1 MiB including the browser’s JSON indentation. Training also checks the tokenizer limit of 1,024 tokens per example including template and end token.

## Train locally

Follow the [PyTorch setup](accelerators.md#first-run-with-pytorch) through the probe, model download and verification steps. There is no need to start the lab server. With the example virtual environment and pinned weights in the source directory, use this CPU test on macOS or Linux.

```sh
export SPYRM_ENGINE=torch
export SPYRM_TORCH_PYTHON="$PWD/.venv/bin/python"
node -e "const j=require('./compute/example.json'); j.device='torch-cpu'; console.log(JSON.stringify(j))" > cpu-job.json
node compute/cli.mjs local cpu-job.json cpu-result
node compute/cli.mjs verify cpu-job.json cpu-result
```

For a configured NVIDIA worker, use the original example with `torch-cuda`. For an Apple silicon MLX setup, follow the [MLX guide](mlx.md), set `SPYRM_PYTHON` and `SPYRM_BASE`, leave `SPYRM_ENGINE` unset and select `mlx-gpu`. An unavailable device fails the job. Compute never silently switches the requested GPU to CPU.

## Submit over SSH

Use this path only when you control the receiving machine or trust its operator with every example. The full job leaves your computer. The browser does not submit it. Spyrm does not provision a server, start a public API or manage the host's lifecycle.

Configure the [private worker](#configure-a-private-worker) first. On your client, use a trusted OpenSSH alias such as `spyrm-gpu`. Confirm its host key through an independent channel and configure noninteractive authentication before submitting.

```sh
node compute/cli.mjs submit compute/example.json gpu-result --host spyrm-gpu
node compute/cli.mjs verify compute/example.json gpu-result
```

The client opens one SSH session and sends only the validated job on standard input. The remote command is fixed to `spyrm-compute`. Host key checking is strict. Agent forwarding, port forwarding and TTY allocation are disabled. Keep the session open until completion. The CLI reports measured training events as newline-delimited JSON, beginning after the frozen model's first validation pass. Short jobs may complete an epoch between step reports.

## Inspect the result

Choose a new output directory for each run. Compute leaves existing directories untouched. A completed run produces two files.

- **`adapter.zip`** contains the adapter weights, configuration and training metadata. In [Echo Library](library.md) select the corresponding catalog GGUF and attach the ZIP. Compare against **Without LoRA** on messages outside both splits.
- **`receipt.json`** records the job digest, selected model and device, rows, optimizer steps, trainable parameters, elapsed training seconds, best epoch, losses and adapter SHA-256. Lower validation loss means the supplied completions became more likely on those examples. It does not measure classification accuracy.

The client checks the archive checksum, base fingerprints, tensor shapes and best checkpoint against the receipt. The `verify` command repeats the checks offline. The receipt is an integrity record. It cannot independently attest to the worker's hardware or honesty. Treat adapters as sensitive because training can memorize examples.

## Configure a private worker

Use a dedicated unprivileged account on a trusted POSIX host. Install the same Spyrm source version as the client and prepare the [runtime and model](accelerators.md) locally. Verify that `local` works on the requested device before enabling SSH access. The worker starts disabled and accepts a single model and device selected by its operator.

For a CUDA installation under `/opt/spyrm`, create a dedicated local scratch directory owned by the worker, such as `/var/lib/spyrm-compute`, with mode `0700`. Keep this separate from the source tree, model directory and Studio workspace. A minimal operator-controlled launcher at `/usr/local/bin/spyrm-compute` can look like this.

```sh
#!/bin/sh
set -eu
umask 077
cd /opt/spyrm
export SPYRM_COMPUTE_ENABLED=1
export SPYRM_COMPUTE_HOME=/var/lib/spyrm-compute
export SPYRM_COMPUTE_MODEL=smollm
export SPYRM_COMPUTE_DEVICE=torch-cuda
export SPYRM_ENGINE=torch
export SPYRM_TORCH_PYTHON=/opt/spyrm/.venv/bin/python
exec /usr/bin/node /opt/spyrm/compute/cli.mjs worker
```

Adjust paths for the host. Use a dedicated authorized public key with a forced command and OpenSSH restrictions. Replace the placeholder with the client's public key. Keep the private key on the client.

```text
restrict,command="/usr/local/bin/spyrm-compute" ssh-ed25519 <client-public-key>
```

Keep the launcher, runtime, SSH configuration and source under operator control. Use a separate device or scheduler for other workloads. The local lock allows one job at a time per scratch directory. It cannot coordinate multiple hosts, containers with separate PID namespaces or separate directories sharing a GPU.

Each invocation reads one job within 30 seconds, runs the existing offline Studio trainer with a three-hour process limit and returns an archive capped at 32 MiB. The worker removes its temporary folder after normal completion or handled failures. A power loss or forced termination can leave private files. Inspect an idle worker before cleaning up. A disconnected session has no resume or automatic retry. Confirm the old process has stopped before resubmitting.

If the worker rejects a request, check the model and device against the launcher's settings, then repeat the example locally on that worker. See [device checks and recovery](accelerators.md#recover-from-a-failed-run) for driver and memory issues. The private worker protocol has been exercised locally with SmolLM2 on PyTorch CPU and MLX Metal, and Qwen2.5 on MLX Metal. Test your actual SSH connection and accelerator before sending sensitive data.

## Plan a queue on your own machines

In Studio → Compute, open **Use a pool of your own workers**. Select the base and device for each worker and enter `local` or a trusted SSH alias. Save the inventory as `workers.json`. The browser does not connect to these machines. The sample [workers.json](../compute/workers.json) has one local Apple GPU worker for SmolLM2.

```sh
node compute/pool.mjs workers.json - job.json second.json
node compute/pool.mjs workers.json RESULTS job.json second.json
```

The dash prints a preview. Replace it with a new directory to run the jobs. Each remote alias also needs a separate explicit argument such as `--allow=lab-west`. Do not approve an alias until you have checked the destination, pinned its SSH host key and reviewed which examples would leave your computer.

The queue accepts up to 32 jobs and eight distinct workers. It matches a job by model and device and assigns it to the worker with the lowest planned number of training rows times epochs. One worker trains one adapter at a time. Each successful result gets an archive and receipt check. Inspect `summary.json` for failures or skipped jobs. Multiple machines can train different adapters. The queue does not pool GPU memory or rent hardware.

## Train a single classifier across CPU workers

```sh
node compute/shards.mjs datasets/inbox.json inbox-model.json local local
```

Two separate processes compute updates from different training rows. The coordinator combines the updates over 24 rounds and chooses a checkpoint and review threshold using validation. The example produced 44 correct decisions on the 48 inbox test rows, including correct reviews. Changing the test labels has no effect on the selected model. This is a small regression check. Local parallelism can be slower than a single worker for small inputs.

The command accepts one to eight workers. To use a trusted remote machine, install the same source and Node version there. Use a dedicated SSH key with a restricted forced command that sets `SPYRM_GRADIENTS=1` and launches `node /absolute/path/to/compute/shards.mjs worker`. Preserve the original SSH command for the worker to check against `spyrm-gradients`. Use the SSH alias in place of a local argument. The remote worker receives numeric features, label indices and weights. These may reveal information about the examples. Only use workers authorized to process the data. The local two-process check does not test an actual network deployment.
