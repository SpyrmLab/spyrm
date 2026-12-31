# Where Spyrm goes next

Spyrm is a lab for building and testing small text classifiers and generative adapters. Its first audience is anyone who needs to sort messages, investigate a mistake or teach the system a new task. Read this list as proposed work. The checks describe what would make a change ready to ship. They do not imply completed work or a promised date.

## Checks for the next release

- **Hardware coverage** · Repeat the same adapter trial and cold start on real CUDA, ROCm and XPU devices. Publish successful and failed runs along with driver versions, memory use and answers.
- **Document search** · Extend the [retrieval study](retrieval.md) with held-out unanswerable questions, scanned documents and human review of generated citations. Count false answers and abstentions separately.
- **Sharing** · Run an independent review of the guest protocol and exercise real two-device sessions over HTTPS, including reconnects, revoked invitations, rate limits and takedown controls. Keep public discovery disabled by default.

## Desktop preview milestones

- **Available now in source** · [Build a single-file trainer and desktop previews](releases.md). Check the contents of each archive without executing a foreign binary.
- **Before stable desktop distribution** · Run a fresh install, upgrade and removal test on every advertised OS and CPU. Verify OS signing, publish checksums and document which combinations passed.
- **Next language experiment** · Extend the [short-answer rerun](short-answers.md) to the longer paired Qwen study against the latest compatible comparison release. Keep the old results available. Record strict failures and use independent readers for free writing.

## Available in this source release

- Lab Pass compares a single Tool router challenger with a fixed reference. Its optional operator service and eligibility checks ship disabled. See [the trial and rollout guide](lab-pass.md).

- Observe six workers, filter by agent, replay a recorded experiment and download daily results. Under **Daily reports**, choose a date and select **Weekly notes** to save a seven-day Markdown summary. The summary marks partial coverage and uses the latest measurement per task.
- Compare existing checkpoints on one message or a [fixed set of examples](field-tests.md). Export a model and check individual decisions offline.
- Train a small classifier in a web worker using your own examples. The CPU engine and deterministic split are shared with the local lab.
- A specialist can continue training an eligible saved checkpoint. It must still meet the same validation and robustness rules as every other candidate.

- Run automatic experiments on structured reports, ferry notices in nine languages and two-step lookups. Compare a challenger with the current selection on fresh cases, new ports and whitespace changes. Inspect [the CPU comparison and raw predictions](challenge.md).
- Fine-tune [generative adapters](generative.md) on a private Mac or Linux host. Compare answers with the frozen model on a separate test set.
- Follow six [language agents](field-lab.md) across writing, structured instructions, lists, math, dialogue and evidence from articles. Try their personal checkpoints in Echo Studio. Compare trials with the instructor and inspect the checks on each draft.
- Inspect the [real-data experiments](field-benchmark.md). Select a task, seed and generation budget. Compare exact and partial matches separately. Explore the distribution of failures before trying a different training strategy.

## Proposed sequence

| Work | What a visitor gets | Evidence required before shipping |
|---|---|---|
| 01 · Travel requests | Fewer valid requests held for review | A new sealed evaluation with separate correct routes, wrong routes, holds and unrelated accepts. No new false accepts on the safety set. |
| 02 · Confusable messages | A side-by-side explanation of why unrelated text got through | New contrast pairs written independently of model outputs. Report both false accepts and lost correct routes. |
| 03 · Contributor datasets | A public queue of proposed tasks | Review license, revision, label policy, duplicates, consent, fixture tests and removal procedure before intake. |
| 04 · Offline lab | Reopen a downloaded model and test it without a network | Reject malformed models and verify prediction parity across supported browsers after disconnecting. |
| 05 · Replay links | Send a specific experiment to a colleague | Stable version identifiers and an explicit expired state. Never publish prompts or private runs. |
| 06 · Corrections | Fix a mistake locally and undo it in the browser | Show changed cases and prove undo restores the exact checkpoint. Keep the test split isolated. |
| 07 · Languages | Separate quality reports for new language tasks | Native review, disjoint examples and per-language results. Interface translation alone is insufficient. |
| 08 · Mobile | A responsive low-power mode | Real Android and iOS traces during startup, streaming, input and training. Include fallback, keyboard and reduced motion tests. |
| 09 · Local integrations | Route text from another app with an explicit abstention outcome | Versioned input contract, isolated local permissions and test clients. No tool execution. |
| 10 · Accelerators | Compare a second backend with the CPU reference | Same examples, objective and device. Publish model size, timing, memory and numerical discrepancies. Keep CPU fallback. |
| 11 · Native packaging | Fewer steps to run a private lab | Verify clean installation, update, rollback and uninstall on every advertised platform. Preserve private workspaces. |
| 12 · Independent evaluation | Human assessments of writing, instruction following and cited facts | Hide model names and order. Record ties, disagreements and uncertainty. Review rights before releasing examples. |

Longer-term investigations include support for additional model families and a compatible local inference API. These require separate privacy and quality reviews.

## Release routine

1. Pick a measurable failure, regression or missing capability. Define a baseline and a pass condition.
2. Keep evaluation cases separate from training. A new set of questions, a newly trained model and an improved model are different events.
3. Run the full suite from a clean source archive, the visitor checks in [public-site.md](public-site.md) and accessibility checks on a narrow screen. Record hardware and browser versions for performance results.
4. Include a reproducible example, limitations and a rollback procedure. If an experiment falls short, keep the old model and explain the result.
5. Review the weekly notes before sharing. An incomplete observation window must stay labeled. Never post from the visitor process.

See [contributing](../CONTRIBUTING.md) and [source boundaries](../SECURITY.md).
