# Teach the six agents

Spyrm has two independent training schedules. The [router](agents.md) learns labels. The language lab learns completions. Each keeps its own history, selections and pause switch. Both use one local compute slot. A visitor can [watch the results](public-site.md) without receiving access to either switch.

## Install the language lab

A CPU-only visitor or router needs no language model. For text training, start with the [MLX setup](mlx.md). The tested targets are an arm64 Mac with Metal and an x86-64 Linux host with the CPU build of MLX. Use Python 3.12 for the installation. Keep the project and runtime on a private local filesystem.

1. Install the project environment and the pinned SmolLM2 model. For automatic decisions, install a compatible `llama-completion` from [llama.cpp](https://github.com/ggml-org/llama.cpp) on PATH. Supply a trusted [Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B) GGUF at `runtime/qwen3.5.gguf` or set `SPYRM_TEACHER` to the absolute file path. The tested CLI on macOS was build 12110. Teacher weights are separate.
2. Install the public [Qwen2.5-0.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct) model and lessons. The full course uses about 1 GB of model files and 350 MB of original inputs plus space for prepared data, packages and training. Review [sources and licenses](#source-material) before downloading. The preparation step uses PyArrow to read the original articles. A separate temporary environment keeps that dependency out of the training process.

```sh
python3 scripts/setup-mlx.py --install
uv run --no-project --python 3.12 --with pyarrow==22.0.0 python -B scripts/setup-world.py --install --members
runtime/venv/bin/python -B scripts/setup-world.py --verify --members
npm run doctor -- --full --probe
npm start
```

Without uv on Linux, use a separate Python 3.12 virtual environment with `pyarrow==22.0.0` for the second command. Base lessons without `--members` omit the article course, longer examples and the five extra languages. The original teacher and SmolLM2 exercises also work independently.

`--install` contacts pinned upstream sources. It checks sizes and SHA-256 digests and refuses an existing mismatched file. For a disconnected host, run `--prepare --members` with the verified raw files already in `runtime/field-inputs` and the weights in `runtime/qwen2.5`. Use `--verify --members` to check prepared files without the raw inputs or PyArrow. For custom locations, pass `--base` and `--runtime` to the setup script, then set `SPYRM_WORLD_BASE` to the model directory and `SPYRM_LESSONS` to the full path of `practice.json` in the prepared directory. Keep the other JSON lesson files beside it.

`npm run doctor` checks the basic installation. `--full` also requires the local MLX environment, both model families, all lessons, ZIP exports and an environment that allows autonomous work. `--probe` makes one offline constrained teacher decision. `--benchmark` checks the extra evaluation files and the data split. These commands never unpause a schedule.

## Work through the first round

Open [Generative training](http://127.0.0.1:4937/generate.html). On a new installation, enable the language agents once. The service stores this choice. Closing the tab leaves the service running. Keep the host awake. The setting `SPYRM_AUTONOMY=0` disables both automatic tracks in that process.

The first round has up to fifteen completed experiments. Three [controlled exercises](generative.md#automatic-training) use SmolLM2. Six shared experiments use Qwen2.5. Each agent then trains its own mixed adapter. A newly installed lesson with no visits joins the least-visited group. One minute separates completed jobs until every installed task has run. After that, the service schedules one job six hours after each success. The next-cycle control lets a private operator request an earlier experiment. A busy slot defers work. If the decision model times out, the service keeps the worker reserved for fifteen seconds and retries the same question with the same seed. Only one such retry is allowed per experiment. The activity view records the wait and clears the active swimmer. Pause cancels the retry. A failed job schedules another experiment fifteen minutes later. A failed or cancelled job does not advance that lesson's data rotation.

For shared experiments, Echo chooses the task and review standard. Pip chooses coverage, Mist chooses adapter size or continuation, Zip chooses the learning rate, Drift chooses the number of passes and Kip chooses a robustness check. Their decisions use one shared local teacher. MLX performs the actual optimization. An individual experiment gives one agent the choice of rate, its own batch and its own model history. These are six adapters on one backbone. The decision model stays frozen.

Open **Research** and select a completed cycle to inspect the time for each stage. Shared experiments show seven intervals, including Drift’s setup and training. Individual experiments show planning, training and evaluation. Each interval runs from the first recorded event of that stage to the next stage or the final decision. This includes waits and retries. It measures elapsed time, independent of GPU utilization. An upgrade can read complete boundaries from the last 60 local events. The page omits the chart when the records are incomplete or the clock moves backwards. The feed contains durations in milliseconds and excludes raw events, commands and model inputs.

| Agent | Main review | Training examples per individual visit |
| --- | --- | --- |
| Echo | Writing | 20 each across five skills |
| Pip | Lists | 36 lists and 16 each on the other skills |
| Mist | Structured instructions | 36 catalog tasks and 16 each on the other skills |
| Zip | Word problems | 36 math problems and 16 each on the other skills |
| Drift | Writing | 36 writing prompts and 16 each on the other skills |
| Kip | Multilingual answers | 36 dialogue examples and 16 each on the other skills |

The full first rotation uses 600 distinct prompts. Each member gets four longer pieces and examples in English, Spanish, French, German, Portuguese, Japanese, Korean, Chinese and Indonesian. The mix is uneven. Japanese, for example, has six extra conversations across the team. Two of each three later rotations substitute a bridge and a comparison question for two English exchanges per agent. All 100 examples still fit in 50 optimizer updates. Each member has 22 validation examples, 24 review questions and two wording variants. The independent article checks cover Indonesian, Korean and English. Two English questions use both relevant Wikipedia articles. No search result is selected by the model.

### What changes after the first visit

A further 216 training pairs come from the same pinned source files. Among them are 24 writing requests, 24 varied instructions, 24 French, Spanish and Portuguese exchanges and 144 problems with three to seven annotated operations. The builder checks each of the 533 annotated operations with exact fractions and matches the final value. This tests the arithmetic in the annotations. A human reference can still contain mistakes. The workshop contains no evaluation prompts.

Each later individual visit uses ten of the 100 slots for two pieces of writing, two varied requests, two conversations and four longer calculations. The agent still reads four long examples and all nine languages. The six agents together see the entire supplement over the next six full rotations. Examples then change hands. At one experiment every six hours, a full rotation of fifteen experiments takes at least 90 hours. Every agent sees a different subset in a given rotation. A private operator can request the next experiment early.

To upgrade, repeat the preparation command with `--members` to create `runtime/workshop.json`. Run `npm run doctor -- --full` after restarting. If that file is missing or differs from the expected digest, the lab can still run the earlier course. The extended check will flag the installation. The live view counts advanced examples only when the server actually used them.

### Additional writing after seven visits

The optional [writing course](writing-course.md) adds 72 public requests and replies. Install it with `--members --writing`, restart the private service and run `npm run doctor -- --full`. From each agent’s eighth individual visit onward, four ordinary writing examples are replaced with assignments in four different languages. The total stays at 100 training examples and 50 optimizer steps per experiment. This keeps the first seven visits reproducible. The visitor feed shows the number of additional briefs actually used. It carries no assignment text.

## Read a decision

Training updates attention adapters while the base stays frozen. Selection uses a separate validation split, then compares the candidate against the current selection or the base. Neither side gets review answers during generation. Only after both runs finish does the scorer evaluate token-weighted reference loss. Lower negative log likelihood (NLL) means better prediction of the reference text.

- Shared writing and dialogue require lower review NLL and enough outputs passing length and repetition checks. Dialogue also checks that no measured language's loss rises by more than 2%. A favorable loss cannot establish truth, voice or originality.
- The catalog check requires the supplied facts and order. Math checks the final value and the required ending separately. Lists separate extraction from formatting. Reading requires an exact answer after case and whitespace normalization, preserving punctuation. A copied fragment may still be the wrong answer.
- Mixed selection requires validation improvement, at least a 0.5% drop in combined review loss, no core skill's loss rising more than 3%, and no lost passes on the five core skills, article answers or two probes. The next attempt after lost answers uses smaller steps. A previous selection may continue at half the rate with at least 25 new training prompts. Continuations stop after three successive links and never borrow a sibling's weights.
- The shared writing and dialogue limit is 768 tokens per answer. The mixed review limit is 512. An otherwise successful candidate stays on trial if more review answers exhaust the budget than before. Hitting the limit is a warning. A natural ending exactly at the limit is possible.

Review sets are used repeatedly. They can influence later decisions. Use the [independent benchmark](field-benchmark.md) and your own new prompts to check generalization. A held trial in the UI is available for inspection. It has not replaced the selection.

## Try a draft

Open [Echo Studio](http://127.0.0.1:4937/compose.html). Choose a task, a model and a token limit. The 4B instructor, frozen half-billion parameter model, selected adapter, latest trial, manual adapter and individual agents are labeled separately. Availability depends on installed models and completed experiments. With the 4B instructor, [guided composition and arithmetic](guided.md) can build a draft paragraph by paragraph or evaluate a proposed expression locally. A rejected personal trial can be inspected when the agent has no selected weights.

If another job has the model, **Write when free** holds one new request in this tab for up to 15 minutes. Leave the tab open. Writing starts when the page is visible and the same model is free. Choose **Stop** to cancel. The lab receives no prompt during the wait. If the selected checkpoint changes, review the selection before starting again.

Avoid relying on a draft for decisions that could cause harm. The small adapters can offer unsafe advice even when the output satisfies every format rule. Check recommendations, amounts, names and dates independently.

- For writing, specify language, viewpoint, length, required phrases and ending. Continue a draft on the same checkpoint. A long continuation can trim earlier context and the page reports this. Keep an external copy of work you want to save.
- For a complex brief, ask for suggested checks and review each quote before applying it. The planner can miss or misread instructions. Choose exact counts or limits, set a title format and check for named fields, emphasis and a postscript. For [copying fields into JSON](field-copy.md), supply ordered keys, numeric fields and corresponding labels in the input. The lab checks structure and exact copies separately. See the [format examples](api.md#formatting-in-a-brief).
- Before sending a letter or invitation, check what the draft promises. The browser can underline language about a refund, a new date or another commitment for review. Use the eye button to hide or restore the marks. This simple phrase search in nine languages can flag a paraphrase and miss an invention. Copy and download always use the original text. Verify dates, names and numbers separately.
- For a word problem, select a calculation to highlight it in the answer. Unequal sides show their computed values. The lab reports possible rounding separately. Only complete numeric equalities count. A valid equation can still use the wrong inputs, operations or units. The private Studio also checks numeric steps written with common LaTeX delimiters, multiplication, division and simple fractions. This extra check runs in your browser on the finished draft. It leaves the raw text, automatic revision decision and benchmark results unchanged. The parser skips algebra, percentages, mixed unit labels and rows it cannot read confidently. Review unchecked lines yourself.
- For reading, paste the passage and ask a question. The mark highlights the first literal occurrence of the proposed answer. A passage can support several interpretations. Check whether the highlighted text answers the question. Studio limits each reading answer to a continuous excerpt or ∅. The instructor uses a grammar. Smaller models use a byte-level check on the next token. The regular training reviews and matched CPU studies use unconstrained decoding. This constraint can still produce a wrong quote.
- Echo checks a complete excerpt against the question before revealing it. On a negative result it reads the passage again without the proposed excerpt. When both checks find insufficient evidence, Studio withholds the answer. You can inspect the rejected passage and make your own decision. All checks use the same instructor. Oversized inputs can skip this check. See [the instructor study](instructor.md).
- After a smaller model answers a math or reading question, ask for a second solution. The instructor sees the original question and any passage. The browser compares whole numbers or literal quotes once both responses arrive. It skips ambiguous results. Where two final numbers disagree, select an equation under the comparison to jump to it in the original answer. Both sides must have a checked calculation ending at the reported number. If two short chains add and subtract the same values with different signs, the comparison shows the lines that differ. Check the meaning of each operation against the question. Agreement never promotes an answer automatically.
- For other tasks, a second read gives the instructor the draft to revise. A long draft may be represented by excerpts. Generated prose is never training data by default.

If the operator installed [matching checkpoints](pairs.md), **Compare training** opens a separate comparison. Each pass gets the same prompt. The new checkpoint can be worse. Check the text even if the answers differ by just one number.

Choose **Edit a copy** on a completed writing, language, list or instruction draft. Change the text alongside the original request and the model response. **My edits** keeps separate copies as you move between tasks and models. Download the edited text before reloading or closing the tab. Discarding a copy leaves the model response intact. The clipboard and download controls in the editor use your current text. The regular controls in Studio always use the model response.

A browser worker checks the edited copy using the rules in the original request. The initial counts come from the recorded answer. Browser and lab word boundaries can differ for abbreviations like P.S. Studio calls this out when the original counts differ. A letter that greets a name explicitly given as the sender can trigger a separate reminder to check the recipient. This is a limited pattern check. It cannot establish anyone’s identity. Edits never feed the model, the lab, the automatic training schedule or the reported scores.

If a draft appears to change languages, expand **Language changes** to select a passage. This [local check](editor-language.md) can miss short or mixed text. It leaves every score and draft untouched.

When two drafts are available, choose **Compare**. The arrows take both panes to the same edit, including the gap left by a cut. On a phone the second draft sits below the first. **View this draft** opens that version in Studio. **Escape** keeps your earlier selection. The comparison runs in this tab, uses the original text and sends no extra model request. Long or substantially different drafts appear without markings. A shared phrase or a passed format check has no bearing on factual accuracy.

Studio uses the lab’s validator in your browser before sending a draft or waiting for the compute slot. If two fields conflict, follow the links under the checks to revise them. For example, requiring “New York” while excluding “York” blocks the request. The browser keeps both entries. This checks the form, so you still need to check the wording of the prompt for contradictions.

In **Find checks**, review each quotation and select only the checks you want. Clearing a JSON requirement also clears its dependent keys. A request for a minimum number of occurrences of one letter can get a separate case-insensitive counter beneath the draft. The counter recognizes a limited set of phrases in each supported language. It measures characters in the raw response, including markup, and does not grade meaning. A word frequency check counts whole words instead.

If the end of a draft repeats, **Ask Echo for a fresh draft** keeps the earlier text and tries again from the request. Compare both answers. Extending a clipped draft can also extend a loop.

The [local API](api.md) streams draft text and cancels the request on disconnect. The public site only displays reviewed, predefined sample requests and saved answers. Browser classification runs separately.

### Check a source independently

After [training the optional source checker](instructor.md#train-the-optional-source-checker), choose **Reading** and enter a passage and a question. Use the source check beside the question whenever the lab is idle. A separate half-billion-parameter adapter sees these two fields and warns if evidence seems to be missing. It never grades the answer or changes your draft. The app removes the warning if either field changes. In an independent test it flagged 120 of 192 unsupported questions and also flagged 20 of 288 answerable ones. Read the source in either case.

## Source material

The MIT license covers original Spyrm code. Keep the original dataset licenses and the applicable terms for derivative material. The source ZIP includes preparation code, aggregate measurements, per-answer digests and a small gallery of project-authored prompts with generated responses. Raw corpora and model weights stay outside the archive.

| Source | Use and provenance |
| --- | --- |
| [Databricks Dolly 15k](https://huggingface.co/datasets/databricks/databricks-dolly-15k) | Human writing, extraction and lists. CC BY-SA 3.0. |
| [Museum of Modern Art collection](https://github.com/MuseumofModernArt/collection) | CC0 catalog facts. Spyrm supplies requested formats and generates the corresponding labels and JSON. |
| [GSM8K](https://github.com/openai/grade-school-math) | MIT. Training and test questions use separate upstream files. |
| [OpenAssistant OASST1](https://huggingface.co/datasets/OpenAssistant/oasst1) | Apache 2.0. Selected human conversations, including the supplemental Portuguese, Japanese and Chinese exchanges. |
| [SQuAD 2.0](https://rajpurkar.github.io/SQuAD-explorer/) | English support checks in the optional reading experiments. CC BY-SA 4.0. Keep Wikipedia attribution. |
| [TyDi QA](https://github.com/google-research-datasets/tydiqa) | Indonesian and Korean reading. Retain the original annotation terms and Wikipedia source licenses. The preparation code checks reference spans. |
| [HotpotQA](https://hotpotqa.github.io/) | Two supporting articles per question from the distractor data. CC BY-SA 4.0. Use the original article attributions. |
| [IFEval](https://github.com/google-research/google-research/tree/master/instruction_following_eval) | Evaluation only. Selected prompts with locally implemented checks. |

See `scripts/world_data.py`, `field_library.py`, `dialogue_data.py`, `list_data.py`, `member_data.py` and `bridge_data.py` for exact revisions, row selection and transformations. Neither the public site nor a training job uploads a user's drafts to these sources.
