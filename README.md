<p align="center"><img src="public/art/lesson.png" width="100%" alt="Echo and five young swimmers follow a light across the Spyrm pool"></p>

# Spyrm

[![Lab checks](https://github.com/SpyrmLab/spyrm/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/SpyrmLab/spyrm/actions/workflows/checks.yml) [MIT license](LICENSE) · [Desktop preview 0.28.0](https://github.com/SpyrmLab/spyrm/releases/tag/v0.28.0)

**Train a text model on your computer. See which examples it gets wrong. Take the model with you.**

[Download the offline trainer](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-offline.html) and open the file in your browser. Try the example messages, change a label, then train again. Save the result as a standalone HTML tool you can use offline.

[Mac, Windows & Linux](docs/desktop.md) · [Echo Library](docs/library.md) · [GPU setup](docs/accelerators.md) · [Tour the lab](docs/tour.md) · [Results](docs/results.md) · [Roadmap](docs/roadmap.md) · [Changes](CHANGELOG.md) · [@SpyrmLab](https://x.com/SpyrmLab)

**Quick start** &nbsp; English · [Español](docs/start/es.md) · [Français](docs/start/fr.md) · [Deutsch](docs/start/de.md) · [Português](docs/start/pt-BR.md) · [日本語](docs/start/ja.md) · [한국어](docs/start/ko.md) · [简体中文](docs/start/zh-CN.md) · [Indonesia](docs/start/id.md)

## Pick a starting point

| I want to… | Open | What runs locally |
| --- | --- | --- |
| Ask a question about a file | [Echo Library](docs/library.md) | Search across ten files, read a cited passage and optionally generate an answer with a local model. |
| Choose a language model | [Models and devices](docs/accelerators.md) | Six optional GGUF downloads, your own compatible file, or a private MLX or PyTorch setup. |
| Let someone try a model | [Sharing](docs/library.md#let-someone-try-a-model-without-sending-its-weights) | Export a portable classifier, share an adapter or invite one guest on an enabled server. |
| Try my own examples | [Offline trainer](docs/desktop.md#offline-trainer) | One HTML file trains a classifier on CPU or WebGPU in a browser worker. Save the result as JSON or a self-contained HTML tool. |
| Keep experiments between sessions | [Desktop preview](docs/desktop.md) | The CPU lab with three datasets, history, corrections, comparisons and export. Includes Node.js for Mac, Windows or Linux. |
| Use scripts or change the code | [Source and CLI](docs/cli.md) | Node.js 22+ runs the core with no npm packages to install. |
| Study language models | [Language lab](docs/field-lab.md) | Optional local models and separate setup for writing, reasoning and adapter training. |

The offline trainer and CPU lab work without an account, wallet, GPU or external API. If you have a source checkout, build the single file with `npm run offline`. For prepared packages, see [formats, checksums and build instructions](docs/releases.md).

## Try one real prediction

From the extracted source directory, run these commands with Node.js 22 or newer. Use a fresh output directory.

```sh
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

Look for `"route": "releases"`. Then try a request outside the task and check whether the model holds it for a person. The labels describe possible destinations. Spyrm never invokes the suggested tool.

For the visual lab, run `npm start` and open [127.0.0.1:4937](http://127.0.0.1:4937/). Select **Tool router → Echo + 5 → Start training**. Inspect the held-out mistakes, correct a message and compare the next prediction. Stop the server with Ctrl+C. Keep this private service on loopback.

![Fresh CPU run with Echo in the private Spyrm lab](docs/spyrm.png)

## Ask about a document

Open [Library](http://127.0.0.1:4937/library) in the running lab and choose **Try the field guide**. Click the answer's citation to read it in context. Drop in your own PDF, document or spreadsheet and ask about a detail. **Source search** works immediately. For generated text, select **Models** and choose a local file or an optional download. The example below shows SmolLM2 135M answering from a test PDF on this computer.

Choose **Compare two sheets** for a [worked example](docs/library.md#compare-spreadsheets). See why a total changed and open the rows behind each number. The browser can do the arithmetic offline.

After a cited reply, use [Test evidence](docs/library.md#test-evidence) to hide the supporting material for one question. The same model tries again using only the remaining excerpts. The original files stay intact.

[Compare the six downloads](http://127.0.0.1:4937/library#model-study) on 72 reading questions before installing a model. Pick a language and check the exact answers, replies after removing evidence, and median time. See [how each score is calculated](docs/reader-lesson.md#six-browser-models).

![A ferry departure answer with a clickable reference to page two of the PDF](docs/library.png)

Files and conversation history stay in the tab. Native inference sends the question and selected passages to the private server on this machine. A guest's question goes to the host of that session. Read the [privacy boundaries](docs/library.md#privacy-boundaries) before sharing.

## What the six agents do

**Pip** checks the examples. **Mist**, **Zip** and **Drift** train competing classifiers. **Kip** evaluates their decisions. **Echo** selects a checkpoint and records why it passed or failed. One manual experiment ends when the workers finish. A later attempt can keep the previous winner.

The [autonomous lab](docs/agents.md) uses a shared local instructor and separate worker histories. The [language schedule](docs/field-lab.md) has its own controls. Both need additional setup. The [visitor site](docs/public-site.md) shows recorded events and live measurements through a read-only feed. A disconnected publisher is shown as offline. Private imports stay in the private lab.

## How well does it work?

The default CPU search scored **50/60** on the bundled Tool router test with seed 42. It routed 35 of 40 relevant requests correctly and held 15 of 20 unrelated requests. That leaves **five unrelated messages accepted**. Use a fresh evaluation set before relying on a model. [Reproduce the experiment](docs/training.md).

[Document search](docs/retrieval.md) found an annotated answer from the right paragraph in the first excerpt for **2,482 of 3,454 questions** in nine languages. One of the first four excerpts matched for **2,935**. That measures search alone.

In a [separate document test](docs/document-check.md) across English, Indonesian and Korean, the optional Echo reader returned **33 exact answers with evidence out of 72**. With the evidence removed it still answered **4 of 72**. The previous Qwen path scored 31 and answered 29 controls. The new Qwen path scored 32 and answered 33 controls. Check source material before relying on any model. The [older browser study](docs/reader-lesson.md) uses a different sample.

### Short answers on CPU

Both engines started from the same SmolLM2-135M-Instruct weights. Each task has 24 English test prompts run with three training seeds. Scores count exact matches.

| Task | Spyrm 0.28.0 | Pythia 1.9.0 |
| --- | ---: | ---: |
| Ticket desk and name | 53/72 | 32/72 |
| Travel intent | 54/72 | 45/72 |
| Departure notice | 72/72 | 72/72 |

[Inspect the method and mistakes](docs/short-answers.md) · [All 432 predictions](public/cpu-check.json) · Rescore with `python3 -B scripts/cpu_check.py`.

[MLX training time](docs/training-speed.md) fell by 27–42% on CPU and 56–70% on Metal across these tasks compared with 0.27.0. We ran both releases on the same Mac. A separate Pythia Metal run stopped before its first update. See the [hardware limits](docs/accelerators.md#measured-metal-results).

These short tasks cannot measure general reasoning or long-form quality. The [eight Qwen studies](docs/results.md) use Pythia 1.3.1, with [separate 1.5.0 checks](docs/retest.md). The winner varies by task. Run `npm run --silent results` to rebuild the original tables offline or [judge the writing blind](docs/reading-room.md).

## Guides

| Workflow | References |
| --- | --- |
| Train and export | [File formats](docs/training.md) · [Corrections and runs](docs/tour.md) · [Local API](docs/api.md) · [Backups](docs/operations.md#back-up-and-restore-a-stopped-workspace) |
| Work with language models | [MLX and Qwen](docs/mlx.md) · [Adapters](docs/generative.md) · [Checkpoint pairs](docs/pairs.md) · [Nine languages](docs/writing-course.md) |
| Inspect the evidence | [Method](docs/field-benchmark.md) · [Field tests](docs/field-tests.md) · [Dataset discovery](docs/discovery.md) · [Lab Pass trial](docs/lab-pass.md) |
| Run a visitor site | [Hosting and isolation](docs/public-site.md) · [Downloads and verification](docs/releases.md) · [3D controls and reduced motion](docs/observatory.md) |
| Help improve the lab | [Support](SUPPORT.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) |

## License

Spyrm's original code, project art and original example sets use the [MIT License](LICENSE). The [credits and distribution notes](THIRD_PARTY.md) cover the CPU engine, Three.js, fonts, datasets and desktop runtime. Model weights and larger training corpora are separate downloads. Keep exports private when they contain training vocabulary or example text.
