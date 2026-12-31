<p align="center">
  <a href="#run-the-six-agent-demo"><img src="docs/media/spyrm.png" alt="Spyrm • Train small AI models locally" width="100%"></a>
</p>

<p align="center">
  <strong>Watch six agents train and test a model on your computer.</strong><br>
  Inspect the mistakes, teach a correction and export a tool that works offline.
</p>

<p align="center">
  <a href="https://spyrmlab.github.io/spyrm/"><img src="docs/media/trainer.svg" width="211" alt="Try the browser trainer"></a>
  <a href="https://github.com/SpyrmLab/spyrm/releases/tag/v0.28.0"><img src="docs/media/desktop.svg" width="211" alt="Get the desktop app"></a>
  <a href="#run-the-six-agent-demo"><img src="docs/media/run.svg" width="211" alt="Run the demo"></a>
</p>

<p align="center">
  <a href="examples/README.md">Examples</a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="#ask-a-pdf">Echo Library</a> ·
  <a href="#check-the-results">Benchmarks</a> ·
  <a href="docs/roadmap.md">Roadmap</a> ·
  <a href="#license-and-credits">License</a> ·
  <a href="https://x.com/SpyrmLab">@SpyrmLab</a>
</p>

<p align="center">
  <a href="https://github.com/SpyrmLab/spyrm/actions/workflows/checks.yml"><img src="https://github.com/SpyrmLab/spyrm/actions/workflows/checks.yml/badge.svg?branch=main" alt="Lab checks"></a>
  <a href="https://github.com/SpyrmLab/spyrm/releases/tag/v0.28.0"><img src="https://img.shields.io/badge/preview-v0.28.0-b4fc32?labelColor=132b40" alt="Preview v0.28.0"></a>
  <a href="docs/cli.md"><img src="https://img.shields.io/badge/Node.js-22%2B-71ddff?labelColor=132b40" alt="Node.js 22 or later"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/code-MIT-d0c1ff?labelColor=132b40" alt="Code under MIT"></a>
  <a href="THIRD_PARTY.md#what-travels-with-the-source"><img src="https://img.shields.io/badge/CLINC150-CC_BY_3.0-97ebd1?labelColor=132b40" alt="CLINC150 data under CC BY 3.0"></a>
</p>

<p align="center">
  <strong>English</strong> · <a href="docs/start/es.md">Español</a> · <a href="docs/start/fr.md">Français</a> · <a href="docs/start/de.md">Deutsch</a> · <a href="docs/start/pt-BR.md">Português</a> · <a href="docs/start/ja.md">日本語</a> · <a href="docs/start/ko.md">한국어</a> · <a href="docs/start/zh-CN.md">简体中文</a> · <a href="docs/start/id.md">Bahasa&nbsp;Indonesia</a>
</p>

## Run the six-agent demo

**Why would Echo keep a model that scored 50/60 when a new one scored 51/60?**

Use Git and Node.js 22 or later. This demo ships on **main** and runs offline after cloning. It uses your CPU and the included examples, so you can skip `npm install`.

```sh
git clone https://github.com/SpyrmLab/spyrm.git
cd spyrm
npm run demo
```

[![Echo and Pip prepare the trial. Mist, Zip and Drift compete. Kip checks the winner. The candidate cuts false forwards from five to three but loses one valid request.](docs/media/trial.svg)](examples/README.md#read-the-decision)

The new model catches two unrelated requests. It also stops sending **“Could you explain the file size limit?”** to the docs team. The lab requires the candidate to keep at least as many valid requests on target. The extra point hides a regression.

Each run fits the models from scratch. [See the three changed messages](examples/README.md#read-the-decision) · [Read the code](examples/decision.mjs) · [Inspect the selection rule](pass/trial.mjs)

## Train your own model

**In a browser** · [Train in this tab](https://spyrmlab.github.io/spyrm/) or download the [offline trainer](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-offline.html) and open it. Select **CPU → Train model**. Try `Can you track my package?` and then `Where is the moon?`. The starter model calls both `Delivery`. Change the examples and train again. You can save the result as a portable HTML tool.

**In the lab** · Open the [desktop preview](docs/desktop.md) or run `npm start` in the cloned folder. Visit `http://127.0.0.1:4937` on that computer. Choose **Tool router → Echo + 5 → Start training**. Inspect the mistakes in the run history. Stop the source server with Ctrl+C.

<details>
<summary><strong>Get the desktop preview for macOS, Windows or Linux</strong></summary>

The CPU lab includes Node.js. Add language models separately.

| System | ARM64 | x64 |
| --- | --- | --- |
| macOS | [Apple silicon](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-0.28.0-mac-arm64.zip) | [Intel](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-0.28.0-mac-x64.zip) |
| Windows | [Windows on Arm](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-0.28.0-win-arm64.zip) | [Intel or AMD](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-0.28.0-win-x64.zip) |
| Linux | [ARM64](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-0.28.0-linux-arm64.tar.gz) | [Intel or AMD](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-0.28.0-linux-x64.tar.gz) |

macOS uses an ad hoc signature without Apple notarization. Windows has no publisher signature. Keep system protections enabled. If installation is blocked, use the browser trainer or the source checkout.

[Checksums](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/SHA256SUMS) · [Verify a download](docs/releases.md#verify-a-file) · [All release files](https://github.com/SpyrmLab/spyrm/releases/tag/v0.28.0)

</details>

### Try one real prediction

Train a local support router, teach it one phrase and try a different one. Run this once in a fresh checkout.

```sh
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Any uptime issues?"
node cli.mjs correct runs/first "What is the current uptime?" status
node cli.mjs predict runs/first "Any uptime issues?"
node cli.mjs export runs/first --out runs/router.html
```

The first prediction is `oos` (hold for review). After the correction it becomes `status`. Open `runs/router.html` offline to try your own messages. The label is a suggestion. Spyrm never calls the tool. [Compare with version 0](examples/README.md#teach-a-correction).

## Ask a PDF

In **Echo Library**, choose **Source search** and add [ferry.pdf](examples/ferry.pdf). Ask *What time does the backup ferry depart on Sundays?* Open the citation to check page 2. This works before installing a language model.

[![Echo Library finds 10:40 on page two of the sample PDF.](docs/media/ferry.png)](docs/library.md)

- **Check an answer.** [Choose a local model](docs/library.md#run-a-model) and ask again. Use [Test evidence](docs/library.md#test-evidence) to hide the cited passages and check whether the model still answers.
- **Trace a change.** Choose [Compare two sheets](docs/library.md#compare-spreadsheets). The total rises from 240 to 252. Open **+12** to see Reef gain 18 samples while Cove loses six.
- **Share a model.** [Export a classifier](docs/cli.md#export-or-restore-a-previous-version) or let [one guest try a model](docs/library.md#let-someone-try-a-model-without-sending-its-weights) on an enabled server. A guest’s questions reach the host. Exports can contain learned vocabulary.

## Inside the lab

**Pip** prepares the examples. **Mist** learns from words, **Zip** from word fragments and **Drift** from both. **Kip** checks their predictions. **Echo** coordinates the run and records which model to keep.

The [CPU demo](examples/decision.mjs) runs the six roles in one process. The [visual lab](docs/training.md#echo--5-in-the-lab) uses worker threads. Each manual experiment stops after evaluation. For repeated experiments, configure [the autonomous router](docs/agents.md) or [language lessons](docs/field-lab.md) with a local instructor.

<details>
<summary><strong>Explore the lab, language training and hardware options</strong></summary>

[![Spyrm’s local training lab with Echo and five swimmers](docs/spyrm.png)](docs/tour.md)

| Goal | Start here |
| --- | --- |
| Train on your data | [File formats](docs/training.md#data-and-splits) · [CLI](docs/cli.md) · [Local API](docs/api.md) |
| Fine-tune a language model | [GPU support](docs/accelerators.md) · [MLX](docs/mlx.md) · [LoRA](docs/generative.md) · [Compare checkpoints](docs/pairs.md) |
| Test multilingual writing | [Nine-language course](docs/writing-course.md) · [Blind reading](docs/reading-room.md) |
| Operate a private lab | [Backups](docs/operations.md#back-up-and-restore-a-stopped-workspace) · [Visitor access](docs/public-site.md) · [Privacy](SECURITY.md) |

</details>

## Check the results

On one Mac, both engines trained the same SmolLM2-135M-Instruct base on three short English tasks. Each task used 24 held-out prompts and three seeds. The counts below are exact matches across attempts.

| Task | Spyrm 0.28.0 | Pythia 1.9.0 |
| --- | ---: | ---: |
| Ticket desk and name | 53/72 | 32/72 |
| Travel intent | 54/72 | 45/72 |
| Departure notice | 72/72 | 72/72 |
| **Total** | **179/216** | **149/216** |

These are 72 unique prompts. Travel results are uncertain on this sample. The comparison covers short answers only. [Read the method and errors](docs/short-answers.md) or rescore [all 432 predictions](public/cpu-check.json) with `python3 -B scripts/cpu_check.py`.

| Separate evaluations | Result |
| --- | --- |
| [Search across nine languages](docs/retrieval.md) | The first four excerpts contained the annotated answer from the right paragraph for 2,935 of 3,454 questions. |
| [Document answers](docs/document-check.md) | The optional reader returned 33 exact answers with evidence out of 72. After removing the evidence, it still answered four times. |
| [Adapter training time](docs/training-speed.md) | Compared with 0.27.0 on the same Mac, elapsed time fell 27–42% on CPU and 56–70% on Metal across three tasks. |

[Earlier Qwen experiments](docs/results.md) · [Retests](docs/retest.md) · [Six browser models](docs/reader-lesson.md#six-browser-models)

## Contribute

[Run the checks](CONTRIBUTING.md) · [Report a bug](https://github.com/SpyrmLab/spyrm/issues/new/choose) · [Get help](SUPPORT.md) · [Report a vulnerability privately](SECURITY.md#reporting) · [Code of conduct](CODE_OF_CONDUCT.md)

## License and credits

| What you use | What to keep |
| --- | --- |
| Spyrm code, docs, original artwork and examples | Include the [MIT license and both copyright lines](LICENSE). |
| Travel desk data | Credit Larson et al. (2019), link to [CLINC150](https://github.com/clinc/oos-eval) and [CC BY 3.0](datasets/CLINC-LICENSE.txt), and describe changes. |
| Fonts, the Aya language profile and browser libraries | Keep the [component notices](THIRD_PARTY.md#what-travels-with-the-source) with your copy. |
| External datasets, models and adapters | Check the [terms for the specific sources](THIRD_PARTY.md#optional-components) before sharing. |

[Export the notices](THIRD_PARTY.md#export-the-notices) · [Cite Spyrm](CITATION.cff) · [Check a release](docs/releases.md)

<p align="center"><a href="docs/README.md">All guides</a> · <a href="CHANGELOG.md">Changelog</a> · <a href="https://github.com/SpyrmLab/spyrm/releases">Releases</a> · <a href="#run-the-six-agent-demo">Back to the demo ↑</a></p>
