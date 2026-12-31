# Reproduce the language benchmarks

These eight studies compare training and generation on one frozen [Qwen2.5-0.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct) checkpoint. The primary comparison uses the native CPU path of each engine on the same Apple Silicon host. The instructor, automatic planner and Studio repair tools are absent. These results do not measure a 4B teacher against a smaller model.

[Read all the tables](results.md) or run `npm run --silent results -- --json` for a machine-readable summary. This checks the saved scores without training models. The tables omit private prompts and answers.

Open the Language lab and select a study and a seed. The matching portable records contain the recipe, model and adapter digests, prompts identified by key, per-answer digests, marks, aggregates and paired differences.

| Study and file | Trained adapters | Distinct questions in this study | What changes |
| --- | ---: | ---: | --- |
| [Field](../public/field-benchmark.json) | 16 | 176 | 48 catalog briefs, 24 writing, 24 multi-constraint requests, 64 arithmetic and 16 conversations |
| [Transfer](../public/transfer-benchmark.json) | 16 | 248 | 64 catalog briefs, 16 writing, 24 multi-constraint requests, 128 arithmetic and 16 conversations. Separate questions and a second recipe |
| [Lists](../public/lists-benchmark.json) | 4 | 32 | Extraction and presentation scored separately |
| [Passages](../public/passages-benchmark.json) | 4 | 128 | 32 Indonesian and 32 Korean quotes, 32 English bridge and 32 comparison questions |
| [Members](../public/members-benchmark.json) | 24 | 72 | Six first-round training mixtures. Eight longer writing prompts and the same 64 Indonesian and Korean questions as Passages |
| [Worked solutions](../public/steps-benchmark.json) | 8 new | 128 | New GSM8K questions after training on explanations or equations. Includes a 128-example Transfer control |
| [Nine languages](../public/languages-benchmark.json) | 4 | 108 | A separate split of Aya. Checks language ID, repetition and loss on reference answers |
| [Free writing](../public/notebooks-benchmark.json) | 4 | 24 | New requests from Dolly, OpenAssistant and Aya, up to 896 generated tokens per answer |

The first five studies cover the 592 prompts in the [separate agent exam](#examine-the-six-local-models) and produce 5,376 native answers. Three further studies extend the comparison to **852 distinct prompts, 7,960 native answers and 80 trained adapters**. A question repeated across seeds or checkpoints counts once. Frozen baselines count as answers. The same four Transfer math adapters are reused in the follow-up and count once. Common-decoder replays, Studio outputs and separate controlled tests do not count toward these totals.

## Prepare a private checkout

Use the local Python 3.12 environment from [MLX setup](mlx.md), Node 22 or newer, and a compatible Rust toolchain for [Pythia 1.3.1](https://github.com/PythiaLearning/pythia/tree/04020392c7a817b6311912d6ad229c1c6ff83e9e). Build the original CPU CLI with its debug chat encoder. Keep the evaluation data outside any public folder. Review the [source material and terms](field-lab.md#source-material) first. The setup downloads raw public inputs including two article collections. The measured runs used a Mac with Metal available to MLX even for CPU work.

```sh
git clone https://github.com/PythiaLearning/pythia.git runtime/pythia
git -C runtime/pythia checkout --detach 04020392c7a817b6311912d6ad229c1c6ff83e9e
cargo build --manifest-path runtime/pythia/Cargo.toml --locked -p pythia-cli --release
export SPYRM_PYTHIA="$PWD/runtime/pythia/target/release/pythia"
"$SPYRM_PYTHIA" --version
uv run --no-project --python 3.12 --with pyarrow==22.0.0 python -B scripts/setup-world.py --install --members --benchmark
npm run doctor -- --benchmark
```

The installer verifies pinned bytes and the split boundaries. There are 2,326 training, 144 validation and 112 repeated review prompts. The training total includes 216 examples used only after an agent’s first visit. The matched CPU studies use the earlier, fixed training batches. The evaluation split is separate from all three. It is possible for public text to have been seen during pretraining. Keep raw questions and outputs private. Untrusted text never runs as code.

## Run a study

Start with the shorter list experiment. The alignment option runs each training and validation example through the two tokenizers. It checks the complete chat, response mask, end token and maximum length. A masked terminal newline is allowed. The full command reuses these checks.

```sh
npm run compare -- lists --align-only
npm run compare -- lists
```

For the other studies run these commands individually. A full CPU comparison takes hours. Avoid simultaneous training, process suspension or changing versions in one directory. For a separate rerun, set `SPYRM_EVALUATIONS` to a new private directory.

```sh
npm run compare -- field
npm run compare -- transfer
npm run compare -- passages
npm run compare -- members
```

Each writes `runtime/comparisons/STUDY/work/` and a verified `report.json`. The wrapper never writes into the visitor build. It checks the upstream CLI version. Verify the checkout and binary provenance yourself before attributing a run to a particular revision. Compare the JSON reports with the linked results above. Expect variations across backends, library versions, CPUs and seeds. An interrupted comparison can reuse complete checkpoints and partial prediction batches in a trusted unchanged directory. Preserve an incomplete fit separately before restarting. Never overwrite evidence from a different recipe.

For the [math follow-up](math-course.md), finish Transfer in the same evaluation root and retain the original `field-inputs` folder. For the [nine-language comparison](language-study.md), follow the Aya preparation steps first, including the detector and `PYTHONPATH`. The wrapper reads `course.json` from the languages directory by default. Set `SPYRM_AYA_COURSE` to use another local path. The native language report goes to `languages/work/languages.json`.

```sh
npm run compare -- steps --align-only
npm run compare -- steps
npm run compare -- languages --align-only
npm run compare -- languages
```

For [free writing](writing-course.md), first prepare the optional `--writing --benchmark` packs and install the language detector in the comparison environment. This study has its own validation and question files. The comparison reads `runtime/writing-tests.json`. The lab only loads the training file. A language match and two surface checks cannot establish whether a story is compelling or an explanation is correct.

```sh
npm run compare -- notebooks --align-only
npm run compare -- notebooks
```

The two extra studies use 384 and 256 output tokens respectively. Both seeds repeat the same test. The longer math training runs change the source material, training budget and rate relative to Transfer. Only the two 1,024-example runs isolate the format change from each other. Lingua checks whether the detected language matches the human label. Short or mixed replies may be misidentified or remain unclassified. Grammar and answer quality require a reader.

## What is matched

1. Each engine starts from model digest `fdf756fa7fcbe7404d5c60e26bff1a0c8b8aa1f72ced49e7dd0210fe288fb7fe`. The input pool, chat rendering, targets, validation rows, warmup, learning rate, update count, generation budgets and seeds agree within each pair. [Training code](../scripts/field_benchmark.py) defines all settings.
2. The adapters have rank 8, scale 2 (alpha 16), 24 layers and 1,081,344 trainable attention parameters. The runs use batch size 2, five warmup steps, zero weight decay and validation after each epoch. Both CLIs select trained checkpoints according to their own validation behavior. They can differ in initialization, shuffle order, optimization, kernels, tie handling and stopping. Wall times depend on other work on the host and are descriptive only.
3. Seeds 42 and 91 train independently. Seed 0 in a report means the frozen model. The engine order reverses for the second training seed. The original native decoders use greedy generation without editing or access to reference completions. IFEval prompts use the writing adapter. Member trials use the exact 600-example first rotation and a common fixed recipe across members. Live decisions, subsequent rotations and continued adapters are outside this comparison.
4. Reference losses use one MLX evaluator, weighted by target token count. The PEFT weights are transposed into temporary MLX tensors. A native prefix check on three answers per converted prose checkpoint must pass. This diagnostic can catch conversion errors. It cannot establish complete equivalence.
5. Field and Transfer also run each prose adapter with the same MLX decoder, repetition controls and 256 or 768 tokens. These replays use Metal on a Mac and CPU on Linux. They include the same held-out cases and separate hashes. A completed pass requires passing the text checks and staying below the budget. These numbers measure sensitivity to decoding. They must stay separate from native results.

## Read the scores

- A catalog brief is exact after edge whitespace is removed. An additional check accepts JSON with equivalent values, types and key order. The museum supplied the facts. The requested formats and references were constructed for this test.
- A multi-constraint request must satisfy every locally implemented check. These locally scored questions form a subset of IFEval. Do not compare this score to official results for the full benchmark. No style, truth or usefulness score follows from compliance alone.
- Arithmetic distinguishes the numeric value from a correctly marked final result. A correct value does not prove the steps are sound.
- Writing and dialogue report reference loss (lower is better), word counts, repeated phrases and a mechanical pass. A pass requires at least 12 word units, at most 15% repeated four-word sequences and no detected broken tokens. Word segmentation is approximate. A pass says nothing about originality, native fluency or factual support.
- For reading, an exact match normalizes Unicode NFC, case and whitespace while preserving punctuation. The looser quote check only tests whether an answer appears in the supplied text. Both supporting articles are given for the English task. No retrieval or search is being evaluated.
- Paired differences use Spyrm minus Pythia. Negative differences favor Spyrm for loss. Positive differences favor it for pass counts expressed as rates. The 95% intervals resample paired questions 5,000 times. Seed repeats and member repeats stay together. Catalog variants are grouped by artwork. Small samples, especially the eight long prompts, carry considerable uncertainty. Intervals are descriptive and unadjusted for multiple comparisons.

## Judge the prose yourself

Try the [six-question reading exercise](reading-room.md) with public prompts in nine languages. It reuses the paired Members checkpoints and records no visitor preferences on a server.

After Field and Transfer, create a local blind review. The file contains human prompts and model responses. Keep it outside public directories. The reviewer can skip pairs, give ties and export their decisions. A single reader or automatic judge can have position and style biases. Record disagreement and report missing votes. Automatic choices never substitute for human votes.

```sh
D="${SPYRM_EVALUATIONS:-runtime/comparisons}"
node scripts/blind.mjs runtime "$D/review.html" "$D/field/work" "$D/field/native.json" "$D/transfer/work" "$D/transfer/native.json"
```

See also [the separate 4B instructor evaluation](instructor.md), [the SmolLM2 controlled exercises](challenge.md), [the earlier classifier study](benchmark.md) and [the real-data training guide](field-lab.md).

## Examine the six local models

Once all six agents have a reviewed personal adapter, run a private examination. This uses the models currently offered in Echo Studio, with the same selection policy for every agent. A selected adapter takes priority. Without one, the latest reviewed trial appears explicitly as a trial. The frozen base answers every question too. No model is promoted by this command. Checkpoint files and their training and validation prompt histories are checked before the run.

```sh
runtime/venv/bin/python -B scripts/crew_exam.py --out runtime/crew-01 --plan
runtime/venv/bin/python -B scripts/crew_exam.py --out runtime/crew-01
```

Use the complete pinned lessons and test files. Run on an idle private host, outside resource-intensive training. `--home` selects the private Spyrm directory containing `generations`. `--runtime` selects the prepared input directory. `--base` overrides the model path. Run with the same arguments to resume complete 16-question slices after an interruption. Use a new output directory if the checkpoints, data or scoring code change. Include `--keep-text` at the outset to keep the local model responses for human inspection. Treat them as private.

The test uses the first five studies and contains 592 unique questions and 4,144 responses from seven models. The output directory holds a plan, a mark and digest per response, and a `report.json` summary pairing each agent with the base. It uses the original task templates, without the instructor, prompt suggestions, source constraints or repairs. Writing and dialogue use Spyrm's repetition controls and a fixed per-prompt seed of 42. Other tasks use greedy decoding. Reference loss is calculated only after generation. Counts for prose are basic length and repetition checks. A higher count or lower loss cannot establish writing quality or factual accuracy. The exam covers the same 592 questions as the five studies. It adds no new independent prompts and is separate from matched CPU training against Pythia.

### Read the actual answers without names

For a blind reading of an agent and its base, pass `--keep-text` when starting a new exam. Choose a private directory. If you already have a complete exam with the answers, only run the second command.

```sh
runtime/venv/bin/python -B scripts/crew_exam.py --out runtime/private-exam --keep-text
runtime/venv/bin/python -B scripts/agent_review.py --exam runtime/private-exam --out runtime/reading.html
```

The second command works offline. It verifies the input packs, plan, response digests and question order, then scores all 4,144 saved answers again and checks the summary before making a private HTML file. Use `--verify-only` in place of `--out runtime/reading.html` to omit the file. It reuses the recorded losses and token counts. It cannot prove who generated a response. The exam's 48 writing and 32 dialogue prompts are assigned to the six agents by question ID, independently of their replies. Every reviewer starts with the same assignment. Each agent gets eight stories or writing tasks and five or six dialogue tasks. The page omits identical replies after trimming outer whitespace. It also removes repeated pairs. Left and right positions are balanced within each task and agent.

Read both answers before choosing. Judge accuracy, voice, adherence and the ending. Mark a tie for equally good responses or reject both. Save votes before closing. Importing a file from a different set fails. Reveal locks the votes. The HTML hides model names during review. Someone inspecting the source can still see the key. Each answer may contain mistakes or upsetting text. Keep this file and every exam batch private.

Use `--round 1` through `--round 5` with a new output file to rotate assignments. The full six rounds cover every agent on every question. The base response is reused across rounds. A few preferences per agent cannot establish an overall ranking.

### Link an exam to six recordings

With the same idle private service and checkpoints, make an offline release candidate.

```sh
node scripts/samples.mjs 4937 runtime/gallery-candidate.json runtime/private-exam/report.json
```

The recorder generates 18 answers from the six original briefs. For each brief the instructor rewrites the agent answer. The separate exam never uses that edit. Keep the lab on the same selection until both steps finish. Cycle numbers are local to a workspace. Verify the model digests in the plan before using an archive from a different host. The recorder rejects a different agent, focus, cycle or selection status and checks paired counts before adding the report. A trial remains labeled as a trial.

Review the complete candidate for privacy, safety and rights before copying it to `public/samples.json`. The optional exam section includes only the plan fingerprint, adapter digests, selection information and task summaries. The live feed stays separate. Expand the agent's test results on `/research.html#samples` to compare passes, gains and losses, and answers that reached their token limit. The case count is the denominator in each row. The 4,144 outputs must stay separate from the paired engine comparison.

## Which checks changed after training?

In the first CPU comparison, open **What changed after training?** for a breakdown by engine. Each row of counts comes from pairing a trained prediction with the frozen prediction of the same engine on the same prompt. A newly passed check is one the frozen model missed. A lost pass is the reverse. The other two groups either passed twice or failed twice.

The table states the check it uses. For a word problem it looks at the last number. For the multilingual writing course it uses the two text checks together. For the Aya dialogue course it uses language identification. Other writing and dialogue exercises use length and repetition checks, even when the chart above displays reference loss. None of those writing checks measure overall quality.

Choosing both seeds counts each prompt twice, once per run. Comparing the six original training mixtures counts each prompt once per mixture and seed. The table shows how many such pairs were evaluated. To see a single pass through the prompts, select one seed and, when available, one mixture. The breakdown excludes the separate Pythia 1.5 comparison.
