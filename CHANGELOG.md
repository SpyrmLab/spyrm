# Changes

## 0.30.0 · Spyrm Studio

- [Structured training](docs/generative.md#structured-answers) adds local SmolLM2 and Qwen presets, a balanced example order and optional label constraints.
- [Training results](docs/transfer-results.md) compare individual replies on the original prompts and 72 new ones. The viewer supports English and Indonesian.
- [Desktop checks](docs/releases.md#check-the-host-matrix) can use alternate standard macOS runners without dropping a host check.
- [Places](docs/places-model.md) adds Indonesian, English, Spanish and French routing. The earlier checkpoints and missed decisions remain available.
- [Guided writing and arithmetic](docs/guided.md) add paragraph and expression checks in the local lab.
- [Studio tools](docs/tools.md) add a platform picker, local archive verification, media readers, JavaScript proposals and an MCP server.
- [Matched training](docs/all-projections.md) follows a [three-way CPU study](docs/three-way.md) with wider optional adapters.

- [Arena and Echo Pro](docs/studio.md) add six classifier workers, validation traces, reversible teaching and private model chat.
- [Model market](docs/market.md) provides six example classifiers, side-by-side batch checks, data-only imports and a separate operator review inbox.
- [Compute](docs/compute.md) trains local and SSH jobs with verifiable archive receipts.
- [Two CPU checks](docs/langrad-search.md) compare Spyrm and Langrad on shared inputs.

## 0.29.0 · Inspect a decision

- The [project guide](README.md) walks through a complete local experiment, a PDF lookup, adapter training and reproducible evaluations. The desktop bundles remain previews while platform signing and interactive installation checks are incomplete.
- Desktop checks exercise the packaged runtime and a local training cycle on each supported architecture.

- [Train in your browser](https://spyrmlab.github.io/spyrm/) and save an HTML router. The new export includes both MIT copyright lines. Training happens on the device.
- [Export all source notices](THIRD_PARTY.md#export-the-notices) as text or inspect their license identifiers and hashes as JSON. Use [CITATION.cff](CITATION.cff) for research references.
- Run `npm run demo` in a source checkout to train the Tool router and inspect the three decisions that determined the result.
- [Try a correction or a three-page PDF](examples/README.md) and find the [guide for your setup](docs/README.md). Eight translated quick starts now include a browser exercise.
- Fix relative links in the Windows and Linux `START-HERE.md` files produced by new builds. Published 0.28.0 archives are unchanged.

## 0.28.0 · desktop preview

### Distribution

- Choose [a desktop package or the offline trainer](https://github.com/SpyrmLab/spyrm/releases/tag/v0.28.0) and verify the published checksums.
- The optional Lab Pass service now pins the transitive WebSocket library to `ws` 8.23.4. Run `npm ci --prefix pass --ignore-scripts` to install the reviewed lockfile. The core lab runs without this service.

### Evidence in Echo Library

- [Compare spreadsheets](docs/library.md#compare-spreadsheets) on this device. Trace a change to individual rows even when their order changes. Sum, average, count, take a minimum or maximum, and filter by a column value. The built-in example opens two CSV files.
- [Test evidence](docs/library.md#test-evidence) with a cited answer. Ask again after hiding the source and exact repeats of the answer. See which passages remain. The original conversation stays intact.
- [Find a phrase](docs/library.md#read-a-phrase-locally) with an optional pinned mDeBERTa model on the private lab CPU. The reader can decline to answer. The [document study](docs/document-check.md) pairs 72 questions with 72 controls.
- Search ranking improved on [3,454 multilingual questions](docs/retrieval.md). An annotated answer appeared in the top four excerpts from the correct paragraph 2,935 times, up from 2,824.

### Training and review

- Train the supported MLX adapters with packed frozen projections, smaller CPU batches and bounded reuse of frozen activations. The [comparison](docs/training-speed.md) includes the earlier release and an optional numerical check against mlx-lm.
- Inspect each seed on the Download page. [CPU](docs/short-answers.md) runs compare Spyrm with Pythia 1.9.0. [Metal](docs/accelerators.md#measured-metal-results) compares MLX and PyTorch MPS on one Mac. The Pythia Metal trial failed before training, so it has no GPU score.

## 0.27.0 · earlier candidate

### Echo Library

- Ask across local text, PDF, spreadsheet, presentation and ebook sources. Open a numbered excerpt to read its original context. Use source search without weights or choose a local model.
- Compare six optional GGUF downloads, bring your own compatible file and attach a supported LoRA. Check SHA-256, resume supported downloads, remove stored weights and pick a default. The desktop catalog survives a restart, including partial downloads.
- Check each download on the same 72 reading questions before installing it. Sort the [recorded comparisons](docs/reader-lesson.md#six-browser-models) by exact answers, replies after removing evidence, download size or median time.
- Compare a reply to another installed model or the same GGUF without its adapter. Inspect both sets of citations. Recreate the [reading lesson](docs/reader-lesson.md) from public data.
- Reuse one private model for up to 45 seconds. Release it from Models, or disable reuse with `SPYRM_CHAT_CACHE=0`. Local MLX and PyTorch Library questions go through a pipe without a prompt file.
- Export classifiers as portable files or short links when space permits. Try a private guest invitation on an enabled server. A separate, optional directory lists offers only after host consent. Hosts approve and revoke access.

### Training and results

- Train a browser classifier on CPU or WebGPU, including from a single offline file. In the source lab, choose a PyTorch backend or Apple MLX for supported manual text adapters.
- Compare [432 CPU predictions](docs/short-answers.md) with Pythia 1.6.0 and [432 Metal predictions](docs/accelerators.md) across two Spyrm backends. Inspect the [multilingual passage test](docs/retrieval.md).
- Apple silicon has local test results. CUDA, ROCm and XPU still need physical device checks. Desktop builds remain previews. Guest sessions are disabled by default.

## 0.26.0 · release candidate

### Downloads

- Train a classifier in one offline HTML file. Edit examples, test predictions and save an independent HTML tool or JSON weights.
- Open the CPU lab in a native macOS window or use a bundled local browser launcher on Windows and Linux. Each platform has a separate ARM64 and x86-64 package.
- Use the **Download** link to see the available files, their sizes and SHA-256 digests. Desktop archives support interrupted transfers. The visitor process checks the source, offline file and package metadata before advertising packages.

### Evaluation

- Repeated the three short CPU tasks against Pythia 1.6.0. Inspect [432 predictions](docs/short-answers.md) by task and seed, including errors from both engines. Historical comparisons remain separate.

### Distribution and privacy

- Start the desktop lab on a random loopback port with a one-time launch link, a session cookie and a separate workspace. The source server retains its documented single-user interface.
- Read quick starts in nine languages, third-party notices, the release checklist and the private reporting guide.
- Check the [desktop preview limits](docs/desktop.md) before downloading. Language-model weights and the optional request service remain separate.

### Upgrading

Back up a stopped workspace before changing versions. Desktop uses its own directory. It leaves the source lab and operator data alone. The visitor site can serve the offline trainer and source without mounting desktop files. See [release instructions](docs/releases.md).

## Earlier development milestones

The entries below describe work in earlier source snapshots. Public tags and hosted services are independent of this list.

- **0.25** · Added a recorded [Lab Pass experiment](docs/lab-pass.md). It failed the selection rule. The optional request service ships disabled.
- **Language lab** · Added six individual training histories, paired checkpoints, blind reading and [eight CPU studies](docs/results.md). The public view reads filtered measurements.
- **0.21** · Added manual generative adapter training and [controlled CPU experiments](docs/benchmark.md).
- **0.20** · Introduced in-browser training, reusable HTML classifiers, fresh field tests and weekly notes.
- **0.19** · Added reviewed dataset discovery, the read-only observatory and model comparisons.
- **0.18** · Introduced autonomous CPU work with a shared local instructor and six roles.
