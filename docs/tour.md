# Tour the lab

[Choose a download](desktop.md) · [Back to Spyrm](../README.md)

Teach a small model to route messages, draft text or answer questions from a passage. Watch Echo, Pip, Mist, Zip, Drift and Kip train adapters, inspect the mistakes and decide which checkpoint to keep.

![The Spyrm training lab with Echo and the dataset and training controls](spyrm.png)

## Visitor site

Watch the [read-only lab](public-site.md). Follow live classifier decisions and see what the six agents are training in the language lab. Compare saved writing samples and check individual answers in the benchmark. The two feeds show their own connection and freshness. No visitor has training or control access to the host. Keep the private server on loopback.

Choose **Train your own** for a classifier trained entirely in your browser. Edit the example groups, fit the model and review its mistakes. For side-by-side comparisons of existing checkpoints, open **Playground** and choose **Run 24 checks**. The [field test guide](field-tests.md) explains how to replay the result from the JSON weights.

### Follow one message

**Try one message** opens Places & directions when that task is available. Switch between the English and Indonesian examples. A classifier assigns a category to a message. For “Where is the nearest restaurant?” the intended category is `SearchPlace`. “How do I get to the station?” asks for `GetDirections`. The demo does not call a map, answer the question or place a booking.

A score measures the match to one category on this input. A threshold is the minimum score to suggest a category. Review (`oos`) means no feature matched or the top score fell below the threshold. Ask the sender to clarify if needed. Check sensitive requests and disagreements manually. Matching predictions can both be wrong.

Validation helps choose a checkpoint. To estimate accuracy on your own traffic, test on a separate set of new messages, label them first, and count mistakes in each language. In the [paired Places diagnostic](places-check.md), two English-trained models held every Indonesian message for review. Switch the interface to Bahasa Indonesia to read the label names. Messages typed by visitors and the codes returned by the model stay unchanged.

To integrate, download a model JSON. Use the [browser trainer example](../README.md#train-in-the-browser) and the code under **Use the JSON in your app** in the trainer. Start with suggestions a person can override. Check exported vocabulary before sharing a model.

### Check browser traffic

[The optional visitor check](../scripts/visitor-check.mjs) runs against a [local visitor site](public-site.md) with Places available. With Playwright and its browsers installed in a test environment, run this from the source folder. Set the origin to the actual visitor port.

```sh
node --input-type=module <<'JS'
import {chromium, webkit} from 'playwright'
import {visitorCheck} from './scripts/visitor-check.mjs'
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch()
  try { console.log(await visitorCheck(browser, 'http://127.0.0.1:4940')) }
  finally { await browser.close() }
}
JS
```

The check inserts a synthetic marker in Playground, training rows and the trained model's input. It inspects HTTP request URLs, available headers and bodies observed by Playwright, page WebSocket creation, local and session storage and two downloaded JSON files. In local Chrome and WebKit checks the requests observed were same-origin GETs. The marker was absent from those requests, Web Storage and the Places test report. The exported Pieces model contained fragments of the training word.

Model files, scripts and interface assets still require network requests. These observations cover this build and these interactions only. They cannot rule out transformed data, unobserved browser traffic, extensions, persistence elsewhere, other features or changes to hosting. Use non-sensitive examples. No independent security audit has been performed.

## Lab Pass

[Compare a real Tool router trial](http://127.0.0.1:4940/pass.html) in the visitor preview. Try both models locally, inspect all 24 diagnostic messages and download the weights. The recorded trial failed its goal despite gaining one correct decision overall.

Training requests are optional and **off by default**. A separate service can verify a signed wallet message, check token balances and queue one bounded CPU experiment. No wallet or dependency installation is needed to inspect the example, train in the browser or run the lab. See the [Lab Pass guide](lab-pass.md).

## Generative training

[Set up the language lab](field-lab.md) on Apple Silicon or Linux x86-64. Each agent learns from its own mix of human-written prompts, museum records, math problems, multilingual conversations and articles. The six share a local teacher. A trial can improve its average and still stay on the bench if it loses earlier correct answers.

- Open **Generative training** in the [private lab](http://127.0.0.1:4937/generate.html). Enable the schedule once or [train your own adapter](generative.md) manually. Compare responses against the frozen model before exporting weights.
- Open [Echo Studio](http://127.0.0.1:4937/compose.html) to write a longer draft, check a brief, inspect equations or ask for an exact quote. Choose the 4B instructor, a smaller model or an available agent. Inference needs a free compute slot.
- [Compare training](pairs.md) on an agent's saved checkpoints. Use a request of your own to check which details changed or disappeared after another lesson. Install verified local pairs to enable this in Echo Studio.
- Add [multilingual writing practice](writing-course.md) to the automatic schedule. Compare both the agents and the two native engines on 24 held-out requests in nine languages.
- [Read the results](results.md) for six agents and a separate eight-study CPU comparison with Pythia. Rebuild every table offline with `npm run --silent results`. See the [benchmark procedure](field-benchmark.md). The [controlled language tasks](challenge.md) and [earlier CPU comparisons](benchmark.md) use different models and scoring rules.

## First swim

Use Node.js 22 or newer. The CPU lab has no npm dependencies. From this directory, run

```sh
npm test
npm start
```

Open [the lab](http://127.0.0.1:4937). A new workspace trains its first Tool router locally. Choose **Try model** to reach the playground, then **Use example** to classify a message. **Try correction** fills in a second message and its intended label. Click **Teach** and inspect how the prediction changes. **Undo edit** restores the previous checkpoint.

Scroll down to browse [Datasets](http://127.0.0.1:4937/#datasets), compare saved checkpoints in [Models](http://127.0.0.1:4937/#models) and inspect [Runs](http://127.0.0.1:4937/#runs). The header links jump to each section without disturbing your setup. Models and Runs have independent searches. Use the four-corner button next to Settings to enter full screen in supported browsers.

## Autonomous lab

With local Qwen weights and llama.cpp installed, six agents work after the browser closes. Each has a separate worker, a role, a set of tools and a record of past decisions. They take turns using a shared local language model. Open an agent's row for its activity, **Network** for a measured snapshot, and **Benchmark** to inspect the selected model. A completed experiment may retain the previous model. **Pause agents** persists across restarts. **Manual lab** keeps the original controls available.

Autonomous work starts with the three built-in datasets. Turn on [public dataset discovery](discovery.md) for reviewed external sources. Open Activity to replay recorded events, inspect a validation error or download a daily report. The [Playground](http://127.0.0.1:4937/playground.html) compares real classifiers on your device. See [server setup and static export](operations.md). Imported examples and manually corrected weights stay outside this loop. See [setup, service controls and limitations](agents.md).

## Watch a manual run

Choose a dataset under the main buttons. The control next to it shows the training method and epoch count. Open it to change either value, import your own examples or adjust the playback speed. Choose **Start training** to watch the run in place.

**Echo + 5** runs three rounds on six local CPU threads. Pip checks the dataset. Mist, Zip and Drift train different classifiers in parallel. Kip tests their decisions. Echo schedules the work, selects a checkpoint and remembers it for the next compatible run. A run ends after evaluation. The team never adds playback pauses.

Click a swimmer's name in the live list to filter **Activity**. **Network** shows measured feature contributions from a recent fit. **Benchmark** explains which checkpoints Echo kept and which earlier decisions a candidate would break. Choose **Verify results** to rescore the saved weights. The [training notes](training.md) explain the split and the decision rule.

For a single CPU method or Auto-select, the web lab enables **Watch each epoch** on first use. The time beside it estimates the added pauses between CPU passes, up to 300 ms each and less than nine seconds total. Uncheck it for full speed. The setting stays in this browser. The initial example, CLI and API default to full speed. CPU training works offline.

In these CPU modes, the live panel identifies the active method. The chart, event log and example scores come from the worker. For built-in datasets, the live panel keeps the latest difficult example for the current method visible and marks its source epoch. The target score compares the same training row just before and after the replay pass. Private imports show a row number. While training, click the live strip under the header to return from anywhere below the pool. Afterward, open **Run log** and drag the slider to inspect recorded epochs. Older runs may lack example scores.

## Meet Echo in 3D

Tap the water to guide Echo, or drag to turn the model. Five young swimmers follow Echo, play chase and take turns leading the group. In the autonomous lab, tap a swimmer to inspect its work. In Swim mode tap a swimmer to lead Echo and the other four through the pool. Tap it again to bring Echo back to the front. During training the five follow Echo in a tighter formation. All six continue swimming in the page margin when you scroll. The same group swims beside the title and down the side of the Playground, language tools and source pages. Point at a dataset or focus a model's Open button to bring Echo over for a closer look. Echo swims over to the results and the playground to point out actual counts and predictions. Try [free swimming](http://127.0.0.1:4937/#swim) or [the 3D viewer](http://127.0.0.1:4937/#echo) for a closer look. You can export a transparent PNG of the current pose. [Controls and rendering](observatory.md) covers keyboard shortcuts, reduced motion and the fallback for devices without WebGL 2.

The globe in the header switches the interface between English (US), Spanish, French, German, Brazilian Portuguese, Japanese, Korean, Simplified Chinese and Indonesian. The first visit uses dark mode. Choose light, dark or system appearance with the adjacent control. Both choices are saved per browser. Training records, dataset messages and class labels keep their original values. Model replies depend on the language of your prompt.

To keep an independent copy of training records and adapters, follow the [backup and restore guide](operations.md#back-up-and-restore-a-stopped-workspace) before changing your installation.

## What to explore

- **Bring your own task.** Import CSV, TSV, JSON, JSONL or individually approved tool decisions. Use 2–24 labels, at least five unique examples per label and optional unrelated messages tagged `oos`. The model recommends one route or holds the request for a person. It never invokes a tool.
- **Watch Echo work.** The CPU trainer tries word, subword and hybrid classifiers, revisits hard examples and selects a checkpoint on validation data. Edits that break known validation decisions or earlier corrections are rejected.
- **Try another learner.** On Apple Silicon, optionally fine-tune SmolLM2-135M-Instruct with MLX LoRA. With a local Qwen3.5 teacher, ask about the results, request a training plan for approval or enable up to three practice suggestions per CPU run. The planner sees summary statistics. The mentor uses one missed validation case.
- **Inspect evidence.** **Evaluation** lists individual decisions, mistakes, held cases and the baseline. Compare two runs trained on the same data or try **Test on fresh examples** with a separate labeled batch. The latter can compare models trained on different data with the same labels.
- **Use your model elsewhere.** Export a CPU router as JSON or an HTML file that works offline. MLX runs export an adapter ZIP with a scoring script and a PEFT conversion. Reports contain private example text. The source ZIP is built separately from a fixed file list with the system `zip` command.

## A small experiment

On the 60 held-out Tool router messages with seed 42, the default CPU search (eight epochs per strategy) got 50 decisions right, against 40 for its word-centroid baseline. A four-epoch MLX run got 36 right, against 16 for the frozen language model. These counts include correct holds. The CPU model accepted 5 of 20 unrelated messages and the adapter accepted 15. Keep a person in the loop.

These numbers describe the development examples only. Repeated use of validation data can overfit it. Test with new conversations that were unavailable during development. These measurements concern single-label routing. Generative adapters and chat use separate models. The six agents have separate controls for routing and generative training. Generative experiments are opt-in and use built-in practice data. External tool execution and hosted inference are outside this release.

## Guides

- [Release roadmap and contribution checks](roadmap.md)
- [Set up the visitor site](public-site.md) · [Reproduce field tests](field-tests.md)
- [Training, data formats and evaluation](training.md)
- [Command line](cli.md)
- [MLX and local Qwen setup](mlx.md)
- [Local HTTP API](api.md)
- [Security and privacy](../SECURITY.md) · [Contributing](../CONTRIBUTING.md)

The server binds only to 127.0.0.1. Change `PORT` for a different port or `SPYRM_HOME` for a separate private workspace. By default the lab saves data in `.spyrm/`. Keep one server per workspace. Never expose it through a public proxy. The router, UI, fonts and datasets load locally. The optional model installer and opt-in public dataset discovery require internet access.

## License and credits

Original Spyrm code, bundled project art and the two original example sets are available under the [MIT License](../LICENSE). The CPU engine builds on the [Local training lab](../engine/LICENSE). The travel subset uses [CLINC150](https://github.com/clinc/oos-eval) by Larson et al. (2019), under [CC BY 3.0](../datasets/CLINC-LICENSE.txt). See the [training guide](training.md) for the subset and attribution. The 3D viewer uses [Three.js r184 under MIT](../public/vendor/THREE-LICENSE.txt). The bundled [TASA Orbiter](../public/fonts/OFL-TASA-Orbiter.txt) and [Commit Mono](../public/fonts/OFL-Commit-Mono.txt) fonts plus the [regional Noto Sans subsets](../public/fonts/README.md) retain their SIL Open Font Licenses. The optional model weights are distributed separately. The desktop preview includes the Node.js runtime. See [third-party notices](../THIRD_PARTY.md).
