# Choose a training device

Spyrm can train and test a text adapter on the computer running the private lab. A visitor can also run a GGUF in [Echo Library](library.md). These use separate runtimes.

| Job | Where it runs | Choices |
| --- | --- | --- |
| Search files and compare columns | Browser worker | CPU, no model download |
| Extract a phrase with [Echo](library.md#read-a-phrase-locally) | Private source lab | Optional mDeBERTa model, PyTorch CPU |
| Teach a router | Browser worker or single-file trainer | CPU or WebGPU, no model download |
| Chat with a GGUF, including an optional LoRA | Browser worker | CPU, WebGPU, or eight layers on WebGPU with the rest on CPU |
| Manual text LoRA, evaluation and generation | Private source lab | PyTorch CPU, CUDA, ROCm, XPU or Metal. Apple silicon also has MLX. |
| Scheduled language lessons and structured MLX jobs | Configured private lab | [Existing MLX setup](mlx.md) and the required local model files |

**Hardware evidence.** This release was exercised on Apple silicon with MLX, PyTorch CPU and Metal, plus a browser CPU, WebGPU and hybrid split. NVIDIA CUDA, AMD ROCm and Intel XPU have device selection and training code. They still need end-to-end tests on their respective hardware. The presence of a Windows or Linux package says nothing about an installed driver. Model weights, Python, PyTorch and GPU drivers are separate from all desktop downloads.

## Browser training

In **Train your own** or the standalone HTML, keep **CPU** for a quick small trial or select **WebGPU**. Use a secure browser context and a compatible driver. The GPU runs the sparse softmax updates for three feature choices. Data splitting, hard-example selection, validation, calibration and held-out scoring run on the CPU. If WebGPU is unavailable, choose CPU to start a new trial. No driver or model is downloaded by this trainer.

Chrome and WebKit on Apple silicon both trained from a loopback page and from the offline HTML. In a small consistency check on three task sizes, 68 held-out routing decisions agreed between CPU and WebGPU in both engines. Agreement measures implementation consistency. It cannot show that every decision was correct or that GPU execution was faster.

## First run with PyTorch

Use the source archive, Node.js 22 or later and a dedicated Python 3.12 environment. From the root of the extracted source, activate a new environment. On macOS or Linux use the following commands.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
```

On Windows use Command Prompt.

```bat
py -3.12 -m venv .venv
.venv\Scripts\activate.bat
```

Choose a compatible build from the [PyTorch installation selector](https://pytorch.org/get-started/locally/). Follow the vendor's supported operating system, Python, GPU and driver combinations. For Intel devices see [PyTorch XPU](https://docs.pytorch.org/docs/stable/notes/get_start_xpu.html). Install PyTorch inside the environment first. The lab does not install or update drivers. The Apple silicon checks used PyTorch 2.16.0. Then run these commands in the same environment.

```sh
python -m pip install --only-binary=:all: -r scripts/torch-requirements.txt
python -B scripts/setup-torch.py --probe
```

The probe uses a real attention operation and checks its backward pass. It prints the backend names visible to this interpreter. To check a specific device, append `--device cuda`, `--device rocm`, `--device xpu`, `--device mps` or `--device cpu`. A missing explicit device fails the check. The automatic choice takes the first available accelerator, falling back to the CPU. ROCm uses the PyTorch CUDA API and has a separate label.

```sh
python -B scripts/setup-torch.py --download
python -B scripts/setup-torch.py --verify
python -B scripts/setup-torch.py --start
```

Only `--download` accesses Hugging Face. It fetches the pinned SmolLM2 135M weights and tokenizer, about 273 MB. Add `--qwen` to each of the three commands to include Qwen2.5 0.5B Instruct, about 1 GB more. Each file must match its pinned length and SHA-256. An existing file with a different digest stops the operation. The download folder must support hard links. Use trusted local disks and keep space for the models, Python environment, training state and exports.

Open [Generative training](http://127.0.0.1:4950/generate.html). Choose a model and device, inspect the example pairs and click **Train adapter**. The default SmolLM2 task uses raw prompts. Qwen2.5 Instruct wraps each prompt as a user turn. Use a held-out question to compare the base with the trained result. The model menu in [Echo Library](http://127.0.0.1:4950/library) lists ready manual adapters for one-turn prompts. Refresh an already-open Library after training.

The launcher uses `runtime/torch-lab` on loopback port 4950. Set `--port` or `--home` to change these. Use a fresh workspace. It leaves the scheduled agents off. Stop the lab with Ctrl+C. This manual path works without a Qwen teacher or the optional field datasets. A successful probe alone does not guarantee that a full model fits.

### Check training and restart on your device

After the weights are installed, run `python -B scripts/setup-torch.py --exercise --device cuda`. Substitute `rocm`, `xpu`, `mps` or `cpu` as appropriate. Add `--qwen` to check both models. This test works offline and uses small built-in color questions. It never selects another device for an explicit request.

The command verifies the installed files, makes two optimizer updates, checks that held-out loss changes, reloads the saved adapter in a separate process and requires a nonempty answer. A failed check exits with an error. It removes the temporary lesson and adapter on normal exit. The JSON summary includes version, backend, elapsed time and loss. It contains no model paths or personal prompts. Passing this test establishes basic functionality for this configuration. It says little about answer quality, larger jobs or other hardware.

The Apple silicon checks passed for both bases on PyTorch CPU and MPS. The [longer comparison](#measured-metal-results) is a separate run.

### Existing installations

An operator who already runs MLX can add a PyTorch interpreter by setting `SPYRM_TORCH_PYTHON` to its absolute path before starting the lab. Keep `SPYRM_PYTHON` for MLX. Set `SPYRM_ENGINE=torch` for a PyTorch-only session and optionally set `SPYRM_TORCH_DEVICE`. The PyTorch launcher sets both for the verified device. Manual training stores the backend with each run. A new chat can run a compatible saved adapter on another configured device. CPU classification still works without these variables.

The source runtime accepts only a known backend label from the page. Weights come from operator-selected `SPYRM_BASE` and `SPYRM_WORLD_BASE` directories. Remote model code is disabled. Do not expose the private studio or its APIs to anyone else. Use the [visitor build](public-site.md) for public use.

## Measured Metal results

On one Apple M6 on December 30, 2026, we tested two Spyrm 0.28.0 training paths. Each score covers 24 English prompts repeated across three seeds. Each duration is the median of three training commands in seconds.

| Task | MLX | PyTorch MPS | MLX seconds | MPS seconds |
| --- | ---: | ---: | ---: | ---: |
| Tickets | 52/72 | 52/72 | 2.727 | 7.967 |
| Travel | 55/72 | 56/72 | 2.743 | 10.550 |
| Notices | 72/72 | 72/72 | 2.556 | 9.850 |

MPS got one more travel label right. The two paths differ in numeric precision and implementation. Background activity also affects elapsed times. See [version-to-version measurements](training-speed.md) for the same MLX tasks on Spyrm 0.27.0.

The separate [Pythia 1.9.0](https://github.com/PythiaLearning/pythia/releases/tag/v1.9.0) Metal ticket command stopped before the first update with `MapRangeError`. We could not score the f16, f32, q4 or q8 attempts on this Mac. There is no comparative Pythia GPU result. For completed runs on both engines, see the [CPU comparison](short-answers.md).

The download page rescored [432 Metal predictions](../public/gpu-check.json) in the browser. To verify the saved record without a model or GPU, run `python3 -B scripts/gpu_check.py`. To make a new Metal comparison, substitute the two virtual environment paths and run the following commands on a Mac with both backends. Use a fresh output folder.

```sh
for task in tickets travel notice
do
  runtime/venv/bin/python -B scripts/benchmark.py spyrm --device gpu --task "$task" --work "out/metal/$task" --base runtime/smollm
  .venv/bin/python -B scripts/benchmark.py spyrm-torch --device gpu --task "$task" --work "out/metal/$task" --base runtime/smollm
done
python3 -B scripts/gpu_check.py out/metal > out/metal-record.json
```

The Metal collector checks the recorded backend. For other hardware, run the PyTorch command alone and retain the per-seed output with its actual accelerator label. Record the OS, driver, build and peak memory. Never relabel a CPU fallback as a GPU result.

## Recover from a failed run

If a GPU cannot allocate the model, unload the browser model, close other GPU jobs, choose SmolLM2 and retry. To separate a packaging issue from a GPU issue, run `python -B scripts/setup-torch.py --probe --device cpu`. When an explicit backend is missing, check the interpreter used by the lab and its PyTorch build. Unsupported GPUs should use a CPU backend. A stopped job has no downloadable adapter until a new run finishes successfully.
