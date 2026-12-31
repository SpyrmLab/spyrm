<p align="center">
  <a href="#run-the-six-agent-demo"><img src="docs/media/spyrm.png" alt="Spyrm • Train small AI models locally" width="100%"></a>
</p>

<p align="center">
  <strong>Watch six agents train and test a model on your computer.</strong><br>
  Inspect the mistakes, teach a correction and export a tool that works offline.
</p>

<p align="center">
  <a href="https://spyrmlab.github.io/spyrm/"><img src="docs/media/trainer.svg" width="211" alt="Try the browser trainer"></a>
  <a href="https://github.com/SpyrmLab/spyrm/releases/latest"><img src="docs/media/desktop.svg" width="211" alt="Get the desktop app"></a>
  <a href="#run-the-six-agent-demo"><img src="docs/media/run.svg" width="211" alt="Run the demo"></a>
</p>

<p align="center">
  <a href="https://spyrmlab.github.io/spyrm/studio.html"><strong>Model Arena</strong></a> ·
  <a href="https://spyrmlab.github.io/spyrm/studio.html#chat">Echo Pro</a> ·
  <a href="https://spyrmlab.github.io/spyrm/market.html">Model market</a> ·
  <a href="docs/compute.md">Compute</a> ·
  <a href="examples/README.md">Examples</a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="#ask-a-pdf">Echo Library</a> ·
  <a href="https://spyrmlab.github.io/spyrm/results.html">Compare answers</a> ·
  <a href="#check-the-results">Benchmarks</a> ·
  <a href="docs/roadmap.md">Roadmap</a> ·
  <a href="#license-and-credits">License</a> ·
  <a href="https://x.com/SpyrmLab">@SpyrmLab</a>
</p>

<p align="center">
  <a href="https://github.com/SpyrmLab/spyrm/actions/workflows/checks.yml"><img src="https://github.com/SpyrmLab/spyrm/actions/workflows/checks.yml/badge.svg?branch=main" alt="Lab checks"></a>
  <a href="https://github.com/SpyrmLab/spyrm/releases/latest"><img src="https://img.shields.io/github/v/release/SpyrmLab/spyrm?color=b4fc32&amp;labelColor=132b40" alt="Latest stable release"></a>
  <a href="docs/cli.md"><img src="https://img.shields.io/badge/Node.js-22%2B-71ddff?labelColor=132b40" alt="Node.js 22 or later"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/code-MIT-d0c1ff?labelColor=132b40" alt="Code under MIT"></a>
  <a href="THIRD_PARTY.md#what-travels-with-the-source"><img src="https://img.shields.io/badge/CLINC150-CC_BY_3.0-97ebd1?labelColor=132b40" alt="CLINC150 data under CC BY 3.0"></a>
</p>

<p align="center">
  <strong>English</strong> · <a href="docs/start/es.md">Español</a> · <a href="docs/start/fr.md">Français</a> · <a href="docs/start/de.md">Deutsch</a> · <a href="docs/start/pt-BR.md">Português</a> · <a href="docs/start/ja.md">日本語</a> · <a href="docs/start/ko.md">한국어</a> · <a href="docs/start/zh-CN.md">简体中文</a> · <a href="docs/start/id.md">Bahasa&nbsp;Indonesia</a>
</p>

## Start in the browser

[Open Spyrm Studio](https://spyrmlab.github.io/spyrm/studio.html). Six workers fit different classifiers to the same messages. Watch them choose checkpoints and compare their decisions. On the starter inbox, Zip routes **My package broke** to delivery. Choose **Teach a correction → Try a correction example → Learn this** to teach returns. Undo the edit to check the difference.

- [Inspect the run](docs/studio.md) one epoch at a time, try your own labels and save the winning model.
- [Ask the team](https://spyrmlab.github.io/spyrm/studio.html#chat) about its measurements. Pick a local GGUF or download a model when you are ready.
- [Compare two classifiers](docs/market.md) on your own messages. Try “Di mana restoran terdekat?” with [Places](docs/places-model.md). It suggests a label. You still need a person or service to handle the request.
- [Try Studio tools](https://spyrmlab.github.io/spyrm/studio.html#tools) and [connect an editor](docs/tools.md). Local add-ons can transcribe audio, read a screenshot and propose a JavaScript change.
- [Check a long draft or a calculation](docs/guided.md) using the local Qwen teacher.
- [Train a LoRA adapter](docs/compute.md) on your own machine or a trusted SSH worker. On the starter inbox Qwen went from 21 to 29 correct routes out of 32, while still assigning a team to 8 of 16 unrelated messages. [Repeat the test](scripts/compute-inbox.mjs) before using it.

Studio runs on GitHub Pages and in this source checkout. [Structured training](docs/generative.md#structured-answers) requires a local MLX installation. The continuous research lab below needs a running host.

### How do the training recipes compare?

[Inspect 144 English prompts and every reply](https://spyrmlab.github.io/spyrm/results.html). We trained on support tickets, travel requests and announcements. Each of two test sets has 24 prompts per task, repeated over three training seeds.

| Training hardware and model | Spyrm Structured | Langrad 0.12.0 | Pythia 1.9.0 |
| --- | ---: | ---: | ---: |
| CPU · SmolLM2 135M | 400/432 | 409/432 | 378/432 |
| Metal · Qwen2.5 0.5B | 416/432 | 413/432 | Not run |

A [later CPU check](docs/cpu-followup.md) on 48 additional synthetic messages gave Spyrm 125/144 and Langrad 122/144. This smaller set covers tickets and travel only. Both comparisons leave uncertainty about future messages.

Spyrm and Langrad tied at 207/216 on the new Qwen prompts. The overall three-answer margin is within sampling uncertainty. On CPU, Spyrm's balanced order gained two on the original set and lost two on the second. [See the method, limitations and the separate label test](docs/transfer-results.md).

<details>
<summary>Earlier recipes on the 72 original prompts</summary>

[Inspect earlier mistakes](docs/three-way.md).

| Training recipe | Exact answers out of 216 |
| --- | ---: |
| Langrad 0.12.0 · seven projections | 206 |
| [Spyrm · seven projections](docs/all-projections.md) | 197 |
| Pythia 1.9.0 · seven projections | 194 |
| Spyrm · attention only | 179 |
| Pythia 1.9.0 · attention only | 149 |

Changing how many parts of the model can learn changes the result. The [follow-up study](docs/all-projections.md) includes the matched Pythia run and learning-rate experiment. This test covers short structured replies. See the separate [writing checks](docs/guided.md) and [four-language routing results](docs/places-model.md) for different tasks.

</details>

## Run the six-agent demo

**Why would Echo keep a model that scored 50/60 when a new one scored 51/60?**

Use Git and Node.js 22 or later. The demo runs offline after cloning. It uses your CPU and the included examples, so you can skip `npm install`.

```sh
git clone https://github.com/SpyrmLab/spyrm.git
cd spyrm
npm run demo
```

[![Echo and Pip prepare the trial. Mist, Zip and Drift compete. Kip checks the winner. The candidate cuts false forwards from five to three but loses one valid request.](docs/media/trial.svg)](examples/README.md#read-the-decision)

The new model catches two unrelated requests. It also stops sending **“Could you explain the file size limit?”** to the docs team. The lab requires the candidate to keep at least as many valid requests on target. The extra point hides a regression.

Each run fits the models from scratch. [See the three changed messages](examples/README.md#read-the-decision) · [Read the code](examples/decision.mjs) · [Inspect the selection rule](pass/trial.mjs)

<details>
<summary><strong>Read the three decisions that changed</strong></summary>

| Message | Reference | Challenger | Right answer |
| --- | --- | --- | --- |
| Could you explain the file size limit? | Docs | Review | Docs |
| Can you play some music? | Human support | Review | Review |
| Teach me how to install a dishwasher. | Docs | Review | Review |

The reference got 35 of 40 valid requests to the right desk and held 15 of 20 unrelated messages. The challenger got 34 and held 17. If you run a support queue, this is where you decide how much a missed request costs.

The demo prints `FAIL` next to one acceptance rule. That describes the challenger. The experiment itself succeeds when Echo catches the regression and keeps the reference.

```sh
node examples/decision.mjs --json
node --test tests/decision-example.test.mjs tests/pass-release.test.mjs
```

Try inspecting the [selection score](engine/training.mjs) before you look at the test cases. Mist and Zip tie at 0.475. Zip wins the tie with three more correct validation decisions. Kip then scores both locked models on messages that played no part in that choice.

</details>

## Choose your starting point

| You want to | Start here | What you need |
| --- | --- | --- |
| Train a small classifier immediately | [Try in browser](https://spyrmlab.github.io/spyrm/) | A current browser |
| Save a tool for offline use | [Single HTML file](#train-in-the-browser) | A browser and the download |
| Watch six agents work | [Desktop or source](#install-the-lab) · [Agent roles](#meet-the-six-agents) | CPU |
| Route your own messages | [CSV exercise](#bring-your-own-examples) · [Corrections](#train-and-correct-a-router) | Node.js 22+ |
| Find evidence in a document | [Ask a PDF](#ask-a-pdf) · [Check a spreadsheet](#compare-two-spreadsheets) | The lab |
| Teach a model to write | [Adapter training](#train-a-language-adapter) · [Blind reading](#review-the-writing-blind) | A Python environment and weights |
| Integrate or self-host | [Architecture](#how-the-lab-works) · [API](#use-the-local-api) · [Visitor view](#run-a-visitor-view) | A trusted computer |
| Review the evidence | [Measurements](#check-the-results) · [Reproduction](#build-and-verify) | Source checkout |

## Train in the browser

[Open the trainer](https://spyrmlab.github.io/spyrm/) or save [spyrm-offline.html](https://github.com/SpyrmLab/spyrm/releases/latest/download/spyrm-offline.html) and open the file directly. The page contains the examples, fonts, trainer and export code. After it loads, you can disconnect.

1. Keep the two sample groups and choose **CPU**.
2. Click **Train model**. The starter split uses 16 examples for training, four for validation and four for testing.
3. In **Try the model**, enter one message at a time.
4. Choose **Download HTML** and open the exported router. Paste the same messages, one per line, then choose **Run model**.

| Message | Starter prediction on CPU | What a person might do |
| --- | --- | --- |
| Can you track my package? | Delivery | Check the shipment |
| Please refund my jacket | Returns | Ask for the order number |
| Where is the moon? | Delivery | Hold for review |

The third prediction is a mistake. Add some unrelated examples and try again with **different** questions. A useful test includes messages that belong at neither desk.

The hosted trainer includes Indonesian starter examples and optional off-topic checks. On CPU, the original English starter scored 4/4 and the Indonesian starter 3/4 on their own tiny tests. Neither four-message test includes unrelated requests. These are different examples. Avoid ranking languages or predicting production performance from these numbers.

The trainer fits a model in the tab. Reloading or editing clears it. HTML and JSON exports may reveal vocabulary, names or fragments of examples. Inspect exports before sharing. See the [browser traffic check and its limits](docs/tour.md#check-browser-traffic).

For a research demo with existing models, use [Playground on a visitor site](docs/tour.md#follow-one-message). The [Indonesian and English Places checks](docs/places-check.md) show how high validation scores can coexist with many missed requests.

## Install the lab

### From source

In the checkout from the [first example](#run-the-six-agent-demo), check the local dependencies and start the service.

```sh
node --version
npm run doctor
npm start
```

Open [the local lab](http://127.0.0.1:4937/) on the computer running the command. On a clean workspace the first Tool router trains automatically. Optional model checks can report missing weights while the CPU lab remains ready.

- Use Node.js 22 or 24 and a local folder you control. Keep the terminal open.
- The core classifier uses Node built-ins. Optional Python environments, a local instructor and the isolated service under `pass/` have their own dependencies.
- Stop the service with **Ctrl+C**. Reopen it in the same folder to recover saved runs.
- For a stable snapshot, extract the [reviewed source ZIP](https://github.com/SpyrmLab/spyrm/releases/latest/download/spyrm-source.zip) into a fresh directory. The development branch can be ahead of the latest release.

### Desktop preview

Choose the [latest packages and checksums](https://github.com/SpyrmLab/spyrm/releases/latest). The archives include the Node.js runtime, local lab and source ZIP. Language model downloads are optional. Choose the architecture of the computer that will run Spyrm.

<details>
<summary>Archived desktop builds · v0.29.0 (before Studio)</summary>

| System | ARM64 | x64 |
| --- | --- | --- |
| macOS | [Apple silicon](https://github.com/SpyrmLab/spyrm/releases/download/v0.29.0/spyrm-0.29.0-mac-arm64.zip) | [Intel](https://github.com/SpyrmLab/spyrm/releases/download/v0.29.0/spyrm-0.29.0-mac-x64.zip) |
| Windows | [Windows on Arm](https://github.com/SpyrmLab/spyrm/releases/download/v0.29.0/spyrm-0.29.0-win-arm64.zip) | [Intel or AMD](https://github.com/SpyrmLab/spyrm/releases/download/v0.29.0/spyrm-0.29.0-win-x64.zip) |
| Linux | [ARM64](https://github.com/SpyrmLab/spyrm/releases/download/v0.29.0/spyrm-0.29.0-linux-arm64.tar.gz) | [Intel or AMD](https://github.com/SpyrmLab/spyrm/releases/download/v0.29.0/spyrm-0.29.0-linux-x64.tar.gz) |

[Checksums](https://github.com/SpyrmLab/spyrm/releases/download/v0.29.0/SHA256SUMS) · [Verify a download](docs/releases.md#verify-a-file) · [All v0.29.0 files](https://github.com/SpyrmLab/spyrm/releases/tag/v0.29.0)

</details>

macOS uses an ad hoc signature without Apple notarization. Windows has no publisher signature. Keep system protections enabled. If installation is blocked, use the browser trainer or the source checkout.

Extract the complete archive. Open Spyrm.app on macOS, run `Spyrm.cmd` on Windows or start `./Spyrm` on a Linux desktop with glibc. Windows and Linux open your default browser. Keep the one-time link private.

The [desktop guide](docs/desktop.md) covers system requirements, workspace locations and how to close the service. Back up an existing workspace before trying another version.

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

## Meet the six agents

Open **Tool router → Echo + 5 → Start training** in the local lab. Watch the three middle branches run in parallel. Each one learns from the same messages, but a word like *refunded* looks different to each learner.

[![The local Spyrm lab with Echo and five specialists](docs/spyrm.png)](docs/tour.md)

| Agent | What it does in a routing experiment |
| --- | --- |
| **Echo** | Coordinates the search, compares validation results and records which checkpoint to keep. |
| **Pip** | Checks class sizes, builds training folds that preserve class proportions and finds mistakes the learners repeat. |
| **Mist** | Treats whole words as features. `refund` and `refunded` count as different words. |
| **Zip** | Uses three-character fragments. Both spellings contain `ref`, `efu` and `fun`. |
| **Drift** | Combines words, fragments and adjacent word pairs to capture phrases like `refund policy`. |
| **Kip** | Recomputes validation decisions independently and scores the locked model on the test split. |

### Follow a prediction

1. Open **Network** during a run. The view samples a fit in progress. Follow the contributions of individual features to a label’s score.
2. Open **Activity** for steps that finished between frames. In a manual run the work stops after evaluation.
3. Choose **Verify results** on a saved model. Spyrm reloads the checkpoint and recomputes test predictions, scores and totals.

Verification checks that the saved result can be reproduced. To measure how well the router handles new requests, collect a fresh batch of labeled messages.

The [command-line demo](examples/decision.mjs) runs the six roles in one process. The [visual experiment](docs/training.md#echo--5-in-the-lab) gives each role a Node worker thread. Both run on the CPU without a language model.

### Let the lab run another experiment

The optional [autonomous router](docs/agents.md) gives each worker a history and a set of decisions. A shared local language model picks from allowed actions. The workers perform the fits and checks. If the model fails to decide, the lab reports the failure and schedules a retry.

For the tested setup, install `llama-completion` from llama.cpp on your path and supply a trusted Qwen3.5 4B GGUF at `runtime/qwen3.5.gguf`. Start the service with `npm start`. A fresh lab starts cycling when the instructor is available.

- Echo selects a task and an objective. Pip chooses a slice to investigate, such as short messages or requests with unfamiliar words.
- Each learner can try a new strategy. For example, Zip can practice the class with the most validation misses or continue from a copy of its previous weights.
- Kip tests transposed letters, split words, joined words and missing final letters. Echo requires better validation utility, no loss of previously correct validation decisions and no drop on any of the four stress checks.

The selection rule can reject every candidate. A retained checkpoint keeps its previous test score. [See the exact decision rules](docs/agents.md#what-decisions-do-the-agents-make).

Closing the tab leaves the service running while the host stays awake. **Pause agents** saves the pause across restarts. Set `SPYRM_AUTONOMY=0` before starting the service to disable both automatic schedules for that process.

### Where new routing data comes from

By default, the autonomous router works with the bundled tasks. Your manual imports stay outside its rotation.

To opt in to [online discovery](docs/discovery.md), set `SPYRM_DISCOVERY=online` before starting the private lab. A separate intake service can also fetch public examples and pass them to the lab over a local socket.

| Step | What the lab checks |
| --- | --- |
| Find a task | Match the publisher, license, revision and labels against approved sources on Hugging Face. |
| Collect examples | Read up to 100 rows per selected class from the upstream training split. |
| Prepare a local split | Filter sensitive patterns, remove duplicates, require 12 distinct messages per class and reserve an unrelated intent for review. |
| Record the source | Save the revision, original labels, license, collection time and a digest of the local snapshot. |

A scan can return no candidates. The lab never fills gaps with invented rows. The local split measures performance on that subset. [Sources and attribution](docs/discovery.md#sources-and-attribution) cover Snips, BANKING77 and CLINC150.

## Train and correct a router

A customer writes **“I paid twice for one order.”** The support team wants this sent to billing. Our starting model ranks billing first, but its score falls below the threshold for routing. Spyrm returns `oos` and leaves the decision to a person.

Try one correction and keep both versions. You can then test whether a small change in wording still trips up the model.

### Run the experiment

From the project root, use Node.js 22 or newer. This example runs on the CPU with the bundled [Inbox messages](datasets/inbox.json). It works offline and needs no server or model download.
Start with a new output directory. The CLI refuses to overwrite existing runs and exports.

```sh
node cli.mjs train inbox --mode Auto --epochs 8 --seed 42 --out runs/desk
node cli.mjs predict runs/desk "I paid twice for one order"

node cli.mjs correct runs/desk "I paid twice for one order" billing
node cli.mjs predict runs/desk "I paid twice for one order"
node cli.mjs predict runs/desk "I paid twice for one order" --version 0
node cli.mjs report runs/desk

node cli.mjs predict runs/desk "I paid twice for my package"
node cli.mjs export runs/desk --out runs/desk.html
node cli.mjs export runs/desk --out runs/desk.json
```

Look for `"accepted": true` and `"version": 1` in the correction result. The original checkpoint remains available with `--version 0`.

| Message | Version | Best label | Score | Route |
| --- | ---: | --- | ---: | --- |
| I paid twice for one order | 0 | billing | 0.464 | `oos` |
| I paid twice for one order | 1 | billing | 0.637 | `billing` |
| I paid twice for my package | 1 | billing | 0.555 | `oos` |

The decision threshold stayed at **0.61**. The correction fixed the first sentence. The similar request about a package still needs review. A model score measures preference for a label. Test real-world accuracy on new messages.

### Read the report

The starting model got **42 of 48** test decisions right. That total combines two different jobs.

| What arrived | Routed correctly | Held for review | Routed incorrectly |
| --- | ---: | ---: | ---: |
| 32 messages with a matching category | 27 | 5 | 0 |
| 16 unrelated messages | — | 15 | 1 |

The 15 correct holds count toward the total. Five real requests also had to wait for a person. If those delays matter to your team, track them alongside the number of unrelated messages that get through.

The corrected version still scores **42/48**. Its report marks the test as a replay. The correction must preserve previously correct validation decisions and prior accepted edits.
For a fresh check, collect new examples independently and keep them out of training and corrections.

## Bring your own examples

A marina gets questions about overnight berths and sailing lessons. What should the router do when someone asks about a museum?

Save this UTF-8 file as `marina.csv` in the project root. The special label `oos` marks unrelated requests that should go to review.

```csv
label,text
berth,Reserve a berth for Friday
berth,Can I book a visitor berth overnight?
berth,How much is a berth for two nights?
berth,Does my berth have shore power?
berth,Is a berth free at the east pier?
lesson,Book a sailing lesson on Sunday
lesson,Can I move my lesson to Friday?
lesson,How much is a private lesson?
lesson,Does a beginner lesson include a life jacket?
lesson,Can two people share one lesson?
oos,Where can I buy fresh bread?
oos,What time does the museum open?
```

From the project root, use Node.js 22 or later and a fresh output directory.

```sh
node cli.mjs train ./marina.csv --out runs/marina
node cli.mjs report runs/marina --details
node cli.mjs predict runs/marina "Can I book a berth for Saturday?"
node cli.mjs predict runs/marina "How much is a lesson for two people?"
node cli.mjs predict runs/marina "Where can I find an ATM?"
```

With the default CPU settings, six rows train the classifier, three guide the choice of model and threshold, and three remain for the test. The two `oos` examples go to validation and test only.

### Read the mistake

Here are the three test decisions from that exact file with seed 42 and eight epochs.

| Held-out message | Expected | Predicted |
| --- | --- | --- |
| Reserve a berth for Friday | `berth` | `berth` |
| Book a sailing lesson on Sunday | `lesson` | `lesson` |
| What time does the museum open? | `oos` | `berth` |

Both known requests reached the right desk. The third went to the marina staff by mistake. In the report, `wrong` is zero because it counts known messages sent to the wrong desk. **`unknownSent` is one** because the router accepted an unrelated request.

Try the ATM question above. This run holds it for review. Two unrelated questions already give different outcomes. To learn more, gather other kinds of unrelated requests and keep a separate evaluation file before adding examples.

### Prepare a larger import

- Choose **2–24 labels** with at least five distinct messages per label. Include at least two unrelated examples if you use `oos`.
- Use [CSV, TSV, JSON or JSONL](docs/training.md#data-and-splits). Each import accepts up to 5,000 messages, 512 characters per message and 750,000 characters overall.
- Keep related conversations together when preparing your own splits. Small variations on the same exchange can make the test look easier.
- For [reviewed tool decisions](docs/training.md#approved-tool-decisions), the function name becomes the label. The classifier suggests a destination. It never calls the function.

**Protect your examples.** Saved CLI runs contain the original messages. The `--details` option prints examples. An [exported classifier](docs/cli.md#export-or-restore-a-previous-version) can reveal words from the training set. Check the vocabulary before sharing it.

## Export and share

Open `runs/desk.html` from the [billing experiment](#train-and-correct-a-router) in a browser. Paste one message per line, up to 500 at a time. Try the two billing messages again with your internet connection off. You can save the predictions as JSON.

| File | What you can do with it | What it carries |
| --- | --- | --- |
| `runs/desk.html` | Classify messages in a browser | Inference code, labels, vocabulary and fitted weights |
| `runs/desk.json` | Load the model in your own program | Model parameters, validation summaries and saved correction vectors |
| `runs/desk/` | Compare versions or resume corrections | Original examples, model versions and reports |

The HTML tool leaves out training rows and correction history. Vocabulary can still reveal names, identifiers or private terms. Review exports before sending them to anyone. Open only trusted HTML files.
When sharing a model trained on Travel desk, retain the [CLINC150 attribution](THIRD_PARTY.md).

<details>
<summary><strong>Load the exported JSON with Node.js</strong></summary>

Save this as `check-router.mjs` in the project root and run `node check-router.mjs`.

```js
import { readFileSync } from 'node:fs'
import { predict } from './engine/index.mjs'

const model = JSON.parse(readFileSync('runs/desk.json', 'utf8'))
const result = predict('I paid twice for one order', model)
console.log(result.route) // billing
```

Treat `oos` as a request for review. Spyrm predicts a destination. Your application decides what to do next.

</details>

### Invite one guest to try a language model

[Echo Library sharing](docs/library.md#let-someone-try-a-model-without-sending-its-weights) is a separate option for a host running an [enabled visitor server](docs/public-site.md#optional-guest-sessions).
For remote use, both people open the same trusted HTTPS site.

1. Choose a model, open **Share** and send the invitation privately.
2. Compare the six digits over a separate trusted channel before admitting the guest.
3. Keep the host tab awake. End the session whenever you like. The limit is 12 questions in 15 minutes.

The host sees the question and reply. The guest gets a fresh conversation without the host’s document index or chat history. Model weights stay with the host. Keep confidential models and
sensitive questions out of shared sessions. Read the [privacy boundaries](docs/library.md#privacy-boundaries).

## Ask a PDF

**What time does the backup ferry depart on Sundays?**

Download the three-page [ferry schedule](examples/ferry.pdf). It has several days and departure times. A plausible time from the wrong row makes a useful test.

1. Open **Library** in the app, or [Echo Library](http://127.0.0.1:4937/library) after `npm start`.
2. Select **Source search**. Choose **Add files** and open the PDF.
3. Ask the question above. Open the numbered citation.
4. Check the day, vessel and departure in the original passage. The backup leaves at **10:40** on Sunday, on page **2**.

[![Echo Library showing the backup ferry departure beside the highlighted source](docs/media/ferry.png)](examples/README.md#check-a-source)

Search returns excerpts even if you have no language model installed. For another question, ask about a price you cannot find in the document. A match on the word *ferry* tells you little about the price.

### Read the same passage two ways

Choose **Models** to load a supported GGUF. Ask the question again. Spyrm passes a small set of excerpts to the model. Open the citation under its answer to see whether the words and numbers actually appear there.

- **Compare** gives another model the same question, context and search results. Switching models releases the previous browser worker.
- **Test evidence** runs the question again after hiding the cited passages and exact repetitions of the answer. Inspect both outputs. Another passage may still imply the answer.
- **Without LoRA** lets you see how much an attached adapter changed one reply.
- The optional [phrase reader](docs/library.md#read-a-phrase-locally) selects a short span of text on the private CPU. Use it for a date or a name. It can decline a question.

[![Two answers to the same question with the source passage open](docs/compare.png)](docs/library.md#compare-two-answers)

<details>
<summary><strong>Choose a model by download size and reading results</strong></summary>

Each row in the [catalog](docs/library.md#run-a-model) points to an exact repository revision. Transfer size excludes the memory needed for context, the model runtime and your documents.

| Model | Format | Approximate download |
| --- | --- | ---: |
| SmolLM2 135M | Q4_K_M | 105 MB |
| SmolLM2 360M | Q8_0 | 386 MB |
| Qwen2.5 0.5B | Q4_K_M | 491 MB |
| Qwen3 0.6B | Q8_0 | 639 MB |
| Qwen2.5 1.5B | Q4_K_M | 1,117 MB |
| Qwen3 1.7B | Q8_0 | 1,834 MB |

In **Models → Compare six models**, filter the recorded questions by language. Sort by correct answers, time or replies after removing evidence. You can inspect the [measurements and method](docs/reader-lesson.md#six-browser-models) before downloading any weights.

Spyrm verifies a completed catalog download against its digest. A supported browser can resume a partial file. **Release memory** unloads the active model. Use **Delete download** to remove a cached desktop copy.

</details>

<details>
<summary><strong>Formats and import limits</strong></summary>

| Input | Searchable content |
| --- | --- |
| PDF | Text layer with page numbers. Run OCR on image-only pages first. |
| DOCX, PPTX, ODT, ODP | Text from paragraphs and slides |
| XLSX, ODS, CSV, TSV | Cell text and rows. Formulas are never executed. |
| EPUB, HTML, HTM, RTF | Extracted text without running scripts or linked resources |
| TXT, MD, MARKDOWN, JSON, JSONL, XML, SRT, VTT, LOG | UTF-8 text |

A tab accepts up to ten files, at most 20 MiB each and 40 MiB combined. PDF imports stop at 240 pages. Complex files can reach [extraction limits](docs/library.md#start-with-a-passage) earlier. Review skipped pages before relying on a result.

</details>

## Compare two spreadsheets

In an empty Library chat, select **Compare two sheets**. The sample files track the number of samples collected at two stations.

| Change | What to check |
| --- | --- |
| Total rises from 240 to 252 | Select **+12** to expand the calculation |
| Reef gains 18 while Cove loses 6 | Check how the two changes add up |
| One row reports 82 samples | Select **82** to inspect the original row |

Ask `sum Samples where Station = Reef`. The **Local calculation** label means the tab computed the result from the data. A generated answer to an unsupported question can look just as confident.

For your own CSV, TSV or XLSX, use one header row and one record per row. Try a count, minimum, maximum or average. A spreadsheet can contain stale cached values, so recalculate the original workbook before importing it.

[See how rows are matched after reordering](docs/library.md#compare-spreadsheets) · [Try the PDF exercise again](#ask-a-pdf)

## Train a language adapter

A router can choose `berth` or `lesson`. A language model can write the departure notice itself. Spyrm uses low-rank adaptation (LoRA) to learn from prompt and completion pairs while keeping the base weights fixed.

### Choose the task and device

| Goal | Training path | Hardware |
| --- | --- | --- |
| Teach a router in a browser | [Single-file trainer](docs/accelerators.md#browser-training) | CPU or WebGPU for model updates. The CPU handles splitting, threshold selection and evaluation. |
| Fit a text adapter manually | [PyTorch](docs/accelerators.md#first-run-with-pytorch) | CPU, Apple Metal via MPS, NVIDIA CUDA, AMD ROCm or Intel XPU with a compatible build and driver. |
| Fit a text adapter or schedule lessons | [MLX](docs/mlx.md#setup) | Apple silicon with Metal, or the CPU build on Linux x86-64. |

The browser trainer needs no model download. Text training requires a separate Python environment and model files. The hardware checks include Apple silicon with MLX, PyTorch CPU and MPS. CUDA, ROCm and XPU still need end-to-end verification on their respective devices.

### Run the first writing lesson

Use **SmolLM2-135M-Instruct** for a raw continuation, or **Qwen2.5-0.5B-Instruct** for an instruction and response. You can train either manually without installing the automatic curriculum.

For the PyTorch path, activate a dedicated Python 3.12 environment and [install the matching PyTorch build](docs/accelerators.md#first-run-with-pytorch) first. Then run the following in that environment.

```sh
python -m pip install --only-binary=:all: -r scripts/torch-requirements.txt
python -B scripts/setup-torch.py --probe
python -B scripts/setup-torch.py --download
python -B scripts/setup-torch.py --verify
python -B scripts/setup-torch.py --start
```

The probe checks a forward and backward pass. The download fetches about 273 MB for SmolLM2. To include Qwen2.5, append `--qwen` to the download, verify and start commands. The extra model takes about 1 GB.

Open [Generative training](http://127.0.0.1:4950/generate.html) on the computer running this launcher. It uses a separate workspace and leaves scheduled work off.

1. Select SmolLM2 and inspect the boat example. It maps a color and dock number to a departure notice.
2. Choose **Train adapter**. The exercise has 48 training pairs and 12 validation pairs. The first validation point measures the frozen model.
3. Find the check mark on the chart. It identifies the trained epoch with the lowest validation loss.
4. Under **Base vs. adapter**, choose **Compare answers**. Inspect the two predictions on 24 unused combinations. Exact matching can penalize a valid paraphrase.

For your own task, replace all three splits with [JSONL pairs](docs/generative.md#prepare-your-examples). Use 8–128 training pairs, 2–32 validation pairs and 1–24 test pairs. Keep a private copy before reloading the page.

To try the result in [Echo Library](docs/library.md), export the adapter ZIP and attach it to a matching GGUF. Quantization can change an answer. Compare the two outputs on the same prompt.

### Schedule writing practice

The [language lab](docs/field-lab.md#install-the-language-lab) uses MLX and a frozen local instructor. Install the lesson files, then choose **Enable agents** under Generative training. The language and routing schedules each have a pause switch and share one compute slot.

In a shared lesson, Echo chooses the task, Pip chooses coverage, Mist chooses adapter size or continuation, Zip sets the learning rate, Drift chooses the number of passes and Kip picks a robustness check.

In individual lessons, each agent keeps its own adapter and history on a shared Qwen2.5 base. Open **Research** to inspect planning, training and evaluation times for a completed cycle. Waits and retries count toward elapsed time.

For a [shared writing experiment](docs/field-lab.md#read-a-decision), the lab checks how well the adapter predicts the reference text and counts outputs that pass length and repetition checks. Those measures leave questions about voice, factual accuracy and originality for a reader.

- [Writing in nine languages](docs/writing-course.md) covers letters, explanations, dialogue, instructions and short stories.
- [Compare two checkpoints](docs/pairs.md) on the same prompt and underline the words that changed.
- [Blind reading](docs/reading-room.md) lets a reviewer judge the answers before seeing which model wrote them.

## Review the writing blind

Open [the reading room](http://127.0.0.1:4937/read.html) in a running source lab. Pick a language. The room shuffles the two recorded answers for each prompt and hides their authors until you vote. A blind link gives the next reader a fresh order and an empty score.

Try reading for one concrete requirement at a time.

| Exercise | What you can check yourself |
| --- | --- |
| Underwater railway | Does the story have four sentences and an audible ending? |
| Museum | Does the JSON use numbers for both fields? |
| Seedlings | Does the answer account for both subtractions in `48 − 12 − 15`? |
| Arrivals | Does the author admit that the order of Nila and Uma is unknown? |

**Highlight differences** makes omissions easier to see. The results record your judgment on these examples. No score here establishes a general writing ranking.

[Read all six prompts](docs/reading-room.md) · [Compare training mixtures](docs/field-benchmark.md#examine-the-six-local-models) · [Inspect the multilingual study](docs/language-study.md)

## How the lab works

[![The browser handles local document search and GGUF inference. A Node.js service manages records, CPU workers and optional Python adapter training.](docs/media/architecture.svg)](docs/operations.md)

### Where a request goes

| Operation | Where it runs | What persists |
| --- | --- | --- |
| Browser trainer | A worker in the open tab | HTML and JSON files you choose to save |
| Manual CPU lab | A local Node service and its workers | Datasets, checkpoints and reports in the lab workspace |
| CLI experiment | A terminal process | The directory named by `--out` |
| Document search | Browser tab | Keep your source files to rebuild the index |
| Browser GGUF | Model worker | Verified downloads where local storage is available |
| Language training | Optional local Python backend | Adapters, reports and the separately installed base |
| Visitor site | A separate server reading an exported feed | Selected public results and published models |

The desktop launcher creates a private session for its own workspace. The source server uses a different access model. Read [the API boundaries](#use-the-local-api) before combining the two.

### Follow Echo through the interface

- Hover a swimmer to identify the matching worker. Focus its row with the keyboard to highlight it in the water.
- Select a swimmer to change the leader in [Swim mode](http://127.0.0.1:4937/#swim). Choose the same leader again to return to Echo.
- A swimmer can move while its worker is idle. Check **Activity** for the actual job, inputs and recorded result.
- Press **Escape** to skip the opening. Use reduced motion to stop automatic swimming and water effects.

[How the 3D view works](docs/observatory.md) · [Manual training](docs/training.md) · [Autonomous schedules](docs/agents.md)

## Use the local API

The source lab started by `npm start` listens on `127.0.0.1:4937` by default. **It has no login or API key.** Other processes on the same computer can read and change private runs.
Use a trusted machine. Keep the port on loopback and never forward it to a public address.

The [desktop preview](docs/desktop.md) uses a separate port, a one-time launch link and a session cookie. Keep the launch link private. The client below targets the source lab.

### Ask a ready model for two predictions

On first startup, the source lab trains a Tool router. Wait until it finishes. Save the following as `client.mjs` and run `node client.mjs` in another terminal.
It sends two sample messages to an existing CPU run and prints only the routes and scores.

```js
const origin = 'http://127.0.0.1:4937'

async function request(path, body) {
  const options = { redirect: 'error', signal: AbortSignal.timeout(5000) }
  if (body) {
    options.method = 'POST'
    options.headers = { 'Content-Type': 'application/json' }
    options.body = JSON.stringify(body)
  }
  const response = await fetch(origin + path, options)
  if (!response.ok) throw Error(`Lab returned HTTP ${response.status}`)
  return response.json()
}

const { runs } = await request('/api/state')
const run = runs.find(r =>
  r.dataset === 'tools' && r.status === 'ready' && r.mode !== 'LoRA'
)
if (!run) throw Error('Finish a CPU Tool router run in the lab first.')

const texts = ['Show me the release notes', 'How deep is the pool?']
const { predictions } = await request('/api/predict', { id: run.id, texts })
for (const { route, score } of predictions) {
  console.log(route, score.toFixed(3))
}
```

On a fresh workspace the output is `releases 0.822` followed by `oos 0.411`. A different run or a corrected model can change both results.

### Build a client

| Request | Use it to |
| --- | --- |
| `GET /api/state` | Find datasets, saved run IDs and the current job |
| `POST /api/train` | Start a job with `{"dataset":"inbox","mode":"Auto"}` and read the ID from the HTTP 202 response |
| `GET /api/events` | Follow training through server-sent events |
| `GET /api/run?id=…` | Recover a job’s status and report after reconnecting |
| `POST /api/predict` | Send a ready run ID and 1–100 messages in `texts` |
| `POST /api/challenge` | Compare one or two compatible models on fresh labeled messages |
| `POST /api/verify` | Recompute a saved CPU run’s test decisions from disk |

Send JSON objects with `Content-Type: application/json`. Browser requests must use the same origin. Wait for `ready` before predicting. Handle `failed` and `stopped` as terminal states.
The [API reference](docs/api.md) includes payloads, event formats and revision checks for corrections.

Stop the lab with `Ctrl+C` before [backing up the workspace](docs/operations.md#back-up-and-restore-a-stopped-workspace). The default `.spyrm/` directory and its unencrypted snapshots contain private data. Protect your backups.
Keep CLI folders such as `runs/desk/` separately. Review [security and recovery guidance](SECURITY.md) before hosting a visitor site.

## Run a visitor view

The [hosted trainer](https://spyrmlab.github.io/spyrm/) teaches a classifier in your tab. A visitor view lets people follow a lab on another computer. To see what they would see, keep `npm start` running and open a second terminal in the source folder.

```sh
npm run preview
```

1. Open [the visitor view](http://127.0.0.1:4940/) alongside the private lab.
2. In the private lab, check **Activity**. Look for the time and task of the last automatic cycle. A fresh installation without an instructor can have an empty feed.
3. In the visitor view, inspect the published results and try a message in **Playground**. Compare the model and timestamp with the lab record.
4. Stop the preview with **Ctrl+C**. The private service can continue working.

### What can leave the lab?

| Feature | What crosses the boundary |
| --- | --- |
| Local preview | A temporary visitor build on loopback reads the selected lab feeds. |
| Hosted observatory | A publisher exports selected records and models to a separate directory. Visitors can download published data. |
| Language feed | A separate publisher reads the language workspace. Without that feed the live language view stays offline. |
| Optional guest room | The host receives the guest's questions. Review the relay and hosting policy before enabling rooms. |
| Lab Pass | The optional operator service handles requests for a bounded Tool router trial. It ships disabled. |

Only expose the isolated visitor server behind HTTPS. Review the exported files, including examples and model vocabulary, as if they were public. Keep the source server, private data, model weights and operator credentials off the web root.

[Set up a visitor server](docs/public-site.md) · [Operate the lab](docs/operations.md) · [Review Lab Pass](docs/lab-pass.md)

## Check the results

**[Spyrm and Langrad on the same inputs](docs/langrad-search.md)** · In 3,454 TyDi QA searches, Spyrm found an answer passage in the first four results 83.6% of the time and Langrad 75.4%. Langrad returned fewer empty lists and led on Indonesian and Swahili at four results. With the same Qwen checkpoint, both engines produced the same 24 travel labels and got 14 right. The study measures retrieval and short classification responses.

These are saved studies of **Spyrm 0.28.0**. The 0.29.0 release keeps the inputs, predictions and scoring instructions available for inspection. Replaying the saved scores uses no model weights. Retraining requires the original models and runtimes.

### Short answers on CPU

[![Exact matches from three repeated trials. Spyrm leads on tickets and travel. Both engines match all departure notices.](docs/media/evaluation.svg)](docs/short-answers.md)

On one Apple silicon Mac, both engines trained SmolLM2-135M-Instruct on the same three English tasks. Each task used 48 training examples, 12 validation examples and 24 unseen prompts. We repeated each experiment with seeds 42, 91 and 137.

| Task | Spyrm 0.28.0 | Pythia 1.9.0 | What had to match |
| --- | ---: | ---: | --- |
| Tickets | 53/72 | 32/72 | Desk and customer name |
| Travel | 54/72 | 45/72 | Exact intent label |
| Notices | 72/72 | 72/72 | Departure notice |
| **Total** | **179/216** | **149/216** | **72 unique prompts** |

**What did Spyrm miss?** With seed 42, Ben's expired verification code went to billing. Pythia sent it to the correct desk, access. A carry-on question produced `carry_on_bags` where the downstream system needed `carry_on`. A human can infer the right meaning. A lookup can fail.

Each prompt appears three times. The travel difference is uncertain on this small sample. This test tells us little about longer writing, explanations or unfamiliar languages.

```sh
python3 -B scripts/cpu_check.py
```

[Check all 432 answers](public/cpu-check.json) · [Repeat the training](docs/short-answers.md) · [Study a longer writing task](docs/field-benchmark.md)

### Finding the source

We measured whether Echo could retrieve the right passage for 3,454 questions in nine languages. A hit needed both the annotated answer and its original paragraph.

| How far the reader looked | Questions with a hit |
| --- | ---: |
| First excerpt | 2,482 |
| First four excerpts | 2,935 |
| First four, Indonesian subset | 330 of 380 |

The extra three excerpts recovered **453** answers. For 519 questions the evidence was still missing from the first four. In 108 of those cases search returned nothing. This [retrieval test](docs/retrieval.md) uses plain text. A scanned page adds a separate recognition problem.

### Answering with evidence

On another set of 72 questions, we removed the supporting passage and repeated each question. The last column counts replies with citations after removal. Lower is better for that column.

| Reader | Exact answer with evidence | Cited reply after removal |
| --- | ---: | ---: |
| Spyrm 0.28 · phrase reader | 33 | 4 |
| Spyrm 0.28 · Qwen | 32 | 33 |
| Pythia 1.9.0 · shared prompt | 29 | 36 |
| Pythia 1.9.0 · native ask | 9 | 49 |

The phrase reader answered more cautiously on the controls. It still missed the strict target on 39 of 72 original questions. The systems use different reading methods. A cited refusal can count as a reply, and the removal check can miss an unsupported claim without a citation.

[See the paired controls](docs/document-check.md) · [Inspect the records](docs/document-check.json) · [Compare six browser models](docs/reader-lesson.md#six-browser-models)

### Training time

Each cell compares the median of three runs on the same Apple M6. Timing starts with the training command and includes validation and writing the adapter. Test generation is timed separately.

| Task | MLX CPU · 0.27 → 0.28 | MLX Metal · 0.27 → 0.28 |
| --- | ---: | ---: |
| Tickets | 10.427 → 6.574 s | 6.188 → 2.727 s |
| Travel | 11.517 → 8.426 s | 9.132 → 2.743 s |
| Notices | 12.469 → 7.251 s | 6.244 → 2.556 s |

All 216 CPU replies stayed identical. Two wrong Metal replies changed wording without changing the exact-match total. These timings apply to this checkpoint and workload. Measure your own task before choosing a device.

[Timing protocol](docs/training-speed.md) · [Earlier Qwen experiments](docs/results.md) · [Retests](docs/retest.md) · [Multilingual writing](docs/language-study.md)

## Build and verify

Use a clean checkout with Node.js 22 or 24, Python 3.11+ and Info-ZIP. The CPU suite exercises real local sockets, so it needs permission to bind to loopback. The optional request service has a separate lockfile.

```sh
npm run doctor
npm test
python3 -B -m unittest discover -s tests -p 'test_*.py'
npm ci --prefix pass --ignore-scripts --no-audit --no-fund
npm test --prefix pass
```

### Rebuild the files a reader downloads

```sh
npm run offline
npm run pack:source
npm run release:check
```

The last command rebuilds the browser file and checks the ZIP against the source allowlist. It also checks documentation links and license notices. If a check fails, start with the file it names. Keep a failed build separate from the release directory.

| File | How to inspect it |
| --- | --- |
| `spyrm-offline.html` | Disconnect, train, export and reopen the router in a fresh tab. |
| `spyrm-source.zip` | Extract to a clean folder, run `npm run demo` and compare the three changed decisions. |
| `downloads.json` | Match each file name, size and digest with the build you intend to serve. |
| `SHA256SUMS` | Compare the hash for your download with a trusted release record. |

[Build all desktop previews](docs/releases.md#build-desktop-packages) · [Inspect the host tests](.github/workflows/desktop.yml) · [Read the CI workflow](.github/workflows/checks.yml)

### Find the implementation

| To investigate | Start with | Follow it to |
| --- | --- | --- |
| A disputed prediction | [CLI](cli.mjs) | [Classifier](engine/index.mjs) · [Training](engine/training.mjs) |
| A model change | [Six-worker team](team.mjs) | [Autonomy](autonomy.mjs) · [Journal](journal.mjs) |
| An imported task | [Intake](intake.mjs) | [Source selection](discovery.mjs) |
| An adapter run | [Generation](generative.mjs) | [Automatic lessons](auto-generation.mjs) |
| A private request | [Local server](server.mjs) | [Workspace](workspace.mjs) |
| A visitor result | [Site build](broadcast/build.mjs) | [Classifier feed](broadcast/publish.mjs) · [Writing feed](broadcast/research.mjs) |

## Troubleshooting

<details>
<summary><strong>My lab is already running or the port is busy</strong></summary>

Open the existing lab first. Running two services against one workspace can damage saved runs. If you need two labs, give each a separate port and workspace. Follow the [lock recovery steps](docs/operations.md#starting-and-recovering-a-private-service) before moving a stale lock.

</details>

<details>
<summary><strong>Echo is swimming but the experiment is idle</strong></summary>

Check the last recorded task in **Activity**. A manual run finishes after evaluation. For another autonomous run, check the local instructor, the pause setting and the next scheduled time. For writing lessons, check the separate [language setup](docs/field-lab.md).

</details>

<details>
<summary><strong>The corrected model still sends my message to review</strong></summary>

Compare the winning label, score and decision threshold on the current and earlier versions. Keep a separate set of new messages. Test unrelated requests before changing the threshold. [Run a field test](docs/field-tests.md).

</details>

<details>
<summary><strong>I can find a paragraph but I cannot generate an answer</strong></summary>

Try the [ferry exercise](#ask-a-pdf) in **Source search**. When the right paragraph appears, check the model download, available memory and browser support. If the text itself is missing, inspect the document for a scanned image or an unsupported layout. [Check the Library guide](docs/library.md).

</details>

## Roadmap

These are proposed experiments. The [roadmap](docs/roadmap.md) tracks the evidence needed for each one.

| Question | Next check |
| --- | --- |
| Can the desktop preview graduate? | Test clean installation, upgrades, removal and signing on every supported platform. |
| Which accelerators help on the same task? | Record cold starts, memory, drivers and failed trials on CUDA, ROCm and XPU hardware. |
| Does the reader know when to stop? | Add unanswerable questions, scanned pages and human citation review. |
| Can guests reconnect safely? | Review the protocol independently and test revocation on two devices over HTTPS. |
| Does writing improve beyond short answers? | Run longer paired trials with blind readers and publish misses alongside wins. |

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
