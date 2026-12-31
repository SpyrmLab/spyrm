# Spyrm documentation

[Project](../README.md) · [Examples](../examples/README.md) · [Downloads](https://github.com/SpyrmLab/spyrm/releases/tag/v0.30.0) · [Troubleshooting](../SUPPORT.md)

## Choose a first experiment

| What you need | Where to begin | What to expect |
| --- | --- | --- |
| A browser | [Studio](studio.md) · [Market](market.md) | Compare six classifiers, correct a decision, chat locally and share models. |
| A training host | [Compute](compute.md) | Run a LoRA job locally or on your own SSH worker. |
| A reproducible comparison | [Langrad and Spyrm](langrad-search.md) | Inspect retrieval by language and reply agreement. |
| A browser | [Open the trainer](https://spyrmlab.github.io/spyrm/) or [download it](desktop.md#offline-trainer) | Classify delivery and return requests, then export the model. |
| Node.js 22+ | [Inspect a decision](../examples/README.md#read-the-decision) | Fit two models and see why the higher total loses. |
| The desktop or source lab | [Find a departure time](../examples/README.md#check-a-source) | Open a citation to page two of a PDF. |
| A local language model | [Compare replies](library.md#compare-two-answers) | Ask two models the same question about an excerpt. |
| A supported training device | [Train a text adapter](generative.md) | Compare completions before and after a lesson. |

**Quick starts** · [English](../README.md) · [Español](start/es.md) · [Français](start/fr.md) · [Deutsch](start/de.md) · [Português](start/pt-BR.md) · [日本語](start/ja.md) · [한국어](start/ko.md) · [简体中文](start/zh-CN.md) · [Bahasa Indonesia](start/id.md)

## Train and use a model

- **First run** · [Desktop setup](desktop.md) · [Lab tour](tour.md) · [Echo and reduced motion](observatory.md)
- **Text classification** · [Datasets and splits](training.md#data-and-splits) · [Training checks](training.md) · [Corrections and exports](cli.md#teach-and-compare)
- **Files and citations** · [Echo Library](library.md) · [Spreadsheets](library.md#compare-spreadsheets) · [Model selection](library.md#choose-a-file-before-downloading) · [Share with a guest](library.md#let-someone-try-a-model-without-sending-its-weights)
- **Code** · [CLI](cli.md) · [Loopback API](api.md) · [Training devices](accelerators.md) · [MLX setup](mlx.md) · [PyTorch setup](accelerators.md#first-run-with-pytorch)

## Follow the six agents

The CPU trial runs once. The two automatic schedules need a local instructor. They share one compute slot and keep separate histories.

- [Router schedule](agents.md) · [Dataset discovery](discovery.md) · [Field tests](field-tests.md) · [Lab Pass](lab-pass.md)
- [Language schedule](field-lab.md) · [Instructor](instructor.md) · [Checkpoint pairs](pairs.md) · [Private editor](editor-language.md)
- [Writing course](writing-course.md) · [Arithmetic](math-course.md) · [Copy fields into JSON](field-copy.md) · [Two-step reasoning](challenge.md)

## Verify a claim

| Question | Evidence |
| --- | --- |
| Which recipe handled unfamiliar prompts? | [Compare all replies](https://spyrmlab.github.io/spyrm/results.html) · [Repeat the training study](transfer-results.md) |
| Did training help? | [Short-answer scores](short-answers.md) · [Training time](training-speed.md) · [Older CPU runs](benchmark.md) |
| Did the reader find the answer? | [Retrieval](retrieval.md) · [Evidence removal](document-check.md) · [Browser models](reader-lesson.md#six-browser-models) |
| Does fluency hold across languages? | [Writing study](language-study.md) · [Blind review](reading-room.md) |
| Can I rerun the study? | [Methods](field-benchmark.md) · [Original results](results.md) · [Retests](retest.md) |

## Operate or contribute

[Private operations](operations.md) · [Visitor site](public-site.md) · [Security and privacy](../SECURITY.md) · [Build and verify packages](releases.md) · [Roadmap](roadmap.md) · [Change history](../CHANGELOG.md) · [Contributing](../CONTRIBUTING.md) · [Licenses and credits](../THIRD_PARTY.md) · [Software citation](../CITATION.cff)
