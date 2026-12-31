# Test the Studio instructor

These runs measure a fixed Qwen3.5 4B instructor inside Echo Studio. Its weights stay frozen. The [comparison between Spyrm and Pythia](field-benchmark.md) uses a different 0.5B base with adapters and no instructor. Keep the two results separate.

## Reproduce the run

Follow the [language lab setup](field-lab.md) and [prepare the study inputs](field-benchmark.md#prepare-a-private-checkout). Use the same instructor file and llama.cpp build when comparing runs. All text and weights stay on your machine. Run the following from the repository root when the lab is idle. The commands use a private directory for full prompts and outputs. Avoid serving its contents.

```sh
umask 077
D=runtime/instructor-check
mkdir -p "$D"
for set in field transfer
do
    flag=""
    if [ "$set" = transfer ]; then flag=--extended; fi
    node scripts/studio-check.mjs "$D/$set" runtime $flag
    python3 -B scripts/studio_scores.py --work "$D/$set" --lessons runtime/lessons.json --out "$D/$set.json" $flag
done
```

Each row goes through the Studio style detector and the instructor once. The request contains the task and prompt. There are no attached solutions, extracted checks, second readings or repairs. The budget is 512 tokens for record conversions and multi-constraint briefs, and 1,024 for arithmetic, writing and conversation. A numeric hit uses the last number. A valid equation only verifies arithmetic for a recognized expression. See the [scoring limits](field-benchmark.md#read-the-scores) before interpreting these results.

## Test the reading constraint

[TyDi QA](https://github.com/google-research-datasets/tydiqa) supplies Indonesian and Korean passages. [HotpotQA](https://hotpotqa.github.io/) supplies English questions requiring a comparison or a connection between two articles. Both supporting articles are provided. [SQuAD 2.0](https://rajpurkar.github.io/SQuAD-explorer/) adds paired questions about one paragraph. One question has a literal answer, the other has no supported answer. Use the official development file under its CC BY-SA 4.0 terms and retain the original Wikipedia attributions. These subsets use custom filtering and scoring. They are unsuitable for leaderboard claims.

The preparation script checks pinned source files, excludes reserved questions and titles and requires a fixed digest before inference. The 384 questions comprise six groups of 64. Every eligible TyDi QA or HotpotQA question comes from the validation split. Each SQuAD article contributes two pairs. Selection precedes inference. Public material may already be familiar to a pretrained model.

```sh
curl --fail --location --proto '=https' --proto-redir '=https' --output runtime/field-inputs/squad-dev-v2.0.json https://rajpurkar.github.io/SQuAD-explorer/dataset/dev-v2.0.json
uv run --no-project --python 3.12 --with pyarrow==22.0.0 python -B scripts/confirm_reading.py --out "$D/confirmation.json"
node scripts/studio-passages.mjs "$D/original" runtime "$D/original.json" --original --confirm "$D/confirmation.json"
node scripts/studio-passages.mjs "$D/quotes" runtime "$D/quotes.json" --confirm "$D/confirmation.json"
node scripts/reading-evidence.mjs "$D/confirmation.json" "$D/original" "$D/quotes" "$D/evidence.json"
```

Each question uses the same 4B weights, seed 42 and 128-token budget. The original instruction requests the shortest quote in the detected language. The revised instruction requests a short answer, adds one fictional example when space permits and constrains decoding to a continuous excerpt or ∅. The comparison measures these changes together. The example contains no label from the evaluation data.

- An exact answer ignores case, Unicode NFC differences and repeated whitespace. Punctuation matters.
- A quote is a literal substring after trimming its outer whitespace. An unrelated passage fragment still counts as a quote.
- Declining earns a hit only for a question labeled unanswerable. On questions with an answer, declining counts as a miss.
- The report retains gains and losses on individual questions. The 95% intervals resample paired differences within each group 5,000 times. The SQuAD subgroups keep questions from the same article together. These are descriptive intervals without adjustment for multiple comparisons.

A model can quote a real passage and still give the wrong answer. Read the entire paragraph before relying on any result.

## Check the 0.5B model separately

Run the same 384 questions with the unmodified small model or pass a local Spyrm Qwen2.5 adapter directory as a fourth argument. Use a different output path for each run. The comparison uses the same weights before and after applying the Studio guide and decoding constraint. The small model gets short fictional examples and a byte-level mask. The instructor never sees these requests. Neither arm uses the answer key during generation.

```sh
node scripts/small-reading.mjs "$D/confirmation.json" runtime "$D/small.json"
```

### Exact agreement before and after the reading guide

Each row has 64 questions. Each model answered every question with its original instruction and then with its own guided decoder. The 0.5B column uses the untrained base. The displayed checks below have not yet been applied.

| Group | 0.5B original | 0.5B guided | 4B original | 4B guided |
| --- | ---: | ---: | ---: | ---: |
| TyDi QA, Indonesian | 20 | 28 | 13 | 44 |
| TyDi QA, Korean | 2 | 21 | 2 | 39 |
| HotpotQA, linking articles | 26 | 30 | 33 | 46 |
| HotpotQA, comparison | 21 | 30 | 4 | 54 |
| SQuAD, supported | 33 | 39 | 36 | 61 |
| SQuAD, unsupported | 0 | 0 | 25 | 21 |

On the 320 answerable items, the small model got 61 additional answers right and lost 15 previously correct answers (102 to 148). The instructor gained 158 and lost two (88 to 244). On unsupported questions, the instructor gained three correct refusals but lost seven. The small model returned a literal quote for every unsupported question. The following two experiments examine this failure independently. Keep these setup-specific numbers separate from benchmark scores for trained adapters.

## Test whether the answer follows from the passage

For the 4B instructor, the previous experiment ends at the initial quote. This second experiment compares that quote with the response actually displayed in Studio. It uses 480 different questions.

```sh
curl --fail --location --proto '=https' --proto-redir '=https' --output runtime/field-inputs/squad-train-v2.0.json https://rajpurkar.github.io/SQuAD-explorer/dataset/train-v2.0.json
uv run --no-project --python 3.12 --with pyarrow==22.0.0 python -B scripts/evidence_data.py --runtime runtime --confirmation "$D/confirmation.json" --out "$D/support"
node scripts/confirm-support.mjs "$D/support/check.json" "$D/support-cache" "$D/support.json"
```

Echo first checks the proposed answer against the passage. If that fails it tries to establish whether a person could answer the question from the source without seeing the proposed quote. The second check uses the same frozen model and can repeat its mistakes. Two rejections result in ∅. A declined or clipped response bypasses the checks. Long inputs can exceed the rereading budget. Studio labels mixed or skipped checks.

The builder verifies source files, excludes previously used questions and holds out whole SQuAD article groups. We used 24 article pairs in the prompt design phase. A separate 80 articles supply training examples for small-model experiments. The validation and review groups get eight articles each. The final 96 SQuAD articles come from the official training file, each with two pairs of questions, totaling 192 answerable and 192 unanswerable cases. Another 24 per group come from TyDi QA in two languages and from the two HotpotQA tasks. All language lab and first-confirmation rows are checked for overlap. This cannot rule out pretraining exposure.

### Observed cost of rereading

The 4B instructor answered the same 480 questions once with constrained copying. To score the second column, we applied the checks to those very proposals. The new check can only decline a proposed excerpt. A correct abstention earns credit only in the last row.

| Independent group | Questions | Before checks | After checks |
| --- | ---: | ---: | ---: |
| TyDi QA, Indonesian | 24 | 16 | 16 |
| TyDi QA, Korean | 24 | 17 | 17 |
| HotpotQA, linking articles | 24 | 17 | 15 |
| HotpotQA, comparison | 24 | 22 | 19 |
| SQuAD, supported | 192 | 128 | 124 |
| SQuAD, unsupported | 192 | 70 | 143 |

This prevented 73 unsupported answers at the cost of nine correct responses. The paired 95% interval for the change in correct abstentions is +31.3 to +44.8 percentage points. For exact answers on the 192 paired supported questions it is −4.2 to −0.5 points. The other four groups are small. In total there were 310 first-pass approvals, 89 rejections after two checks, five disagreements and 76 initial refusals or incomplete outputs. This sample deliberately includes many unsupported questions. Aggregate success on it will depend on that mix. When a valid excerpt is important, read the marked passage even after a refusal.

## Train the optional source checker

This is a separate 0.5B adapter. It estimates whether someone could answer a question from a passage. It never sees Echo’s proposed answer. Its only output in Studio is an advisory flag. The text you wrote, the selected checkpoint and the instructor’s decision stay as they were.

With `$D/support` and `$D/confirmation.json` prepared above, use the Python environment that runs the other local lessons. Leave the lab idle during this one-time training job. Use a new directory if you already have a checker.

```sh
runtime/venv/bin/python -B scripts/evidence_model.py train --evidence "$D/support"
runtime/venv/bin/python -B scripts/evidence_model.py test --evidence "$D/support" --confirmation "$D/confirmation.json"
```

The default destination is `runtime/reader-check`. To use another, add `--adapter PATH` to both commands and set `SPYRM_READER_CHECK` to that absolute path before starting the lab. Keep the four files together. They include the adapter, its configuration, the training record and the calibration manifest. Training refuses to overwrite an existing directory. Keep training records and answer keys out of any web root. The app only needs the four output files in addition to the ordinary language lab setup.

The 3,072 question and passage pairs come from the same 80 SQuAD training articles. The builder adds 2,432 examples to the first 640. Each pair of questions shares a passage, with one supported question and one unsupported question. We trained all 24 attention layers with rank 8 LoRA for one epoch, a batch of two and a peak learning rate of 0.00002. The checker compares the next-token logits for Y and N. It flags a margin strictly below the third-lowest supported margin on the 52 calibration questions. This limits false alarms to at most two of the 36 answerable calibration questions. There is no such guarantee on new data. In the recorded run the cutoff was −3.5.

| Set | Unsupported, flagged | Supported, flagged in error |
| --- | ---: | ---: |
| Calibration | 11/16 | 2/36 |
| Review | 8/16 | 4/40 |
| First reading study | 42/64 | 32/320 |
| Separate 480-question study | 120/192 | 20/288 |

In the last study the checker missed 72 unsupported questions. No warning does not imply a correct answer. All unsupported examples are English, so these figures do not establish that the checker generalizes to missing evidence in other languages. The multi-language and multi-article questions in the table were answerable. This experiment used no Pythia run.

## Follow several instructions at once

This experiment runs the same 4B instructor on requests from [IFEval](https://github.com/google-research/google-research/tree/26d8ccdab6fec61b5c83ad6327ea8bda9e580288/instruction_following_eval). Use the original file prepared by the [language lab](field-lab.md). Choose fresh directories. The model process receives the prompts and keys only. Its suggestions come from each prompt. The separate scorer reads the held-out conditions after generation.

```sh
umask 077
for split in prior fresh
do
    flag=""
    if [ "$split" = prior ]; then flag=--prior; fi
    work="runtime/brief-study/$split"
    python3 -B scripts/brief_exam.py prepare --work "$work" $flag
    node scripts/brief-study.mjs "$work"
    python3 -B scripts/brief_exam.py score --work "$work" $flag
done
```

- The earlier diagnostic contains 48 prompts with 103 checks used in two other studies. The separate set takes all other prompts that combine at least two conditions drawn entirely from the same 15 supported types. This leaves 67 requests with 150 checks. A fixed digest covers their order and wording.
- `direct` sends the prompt by itself. `guided` applies all suggestions without human edits. `final` retains that draft unless Studio accepts a revision. If the planner returns no suggestions, the direct answer counts in all three columns. The interface lets you choose which suggestions to apply.
- Each generation has a 768-token limit and seed 42. Planning and revision cost extra time. A full pass requires every scored check and a complete answer. Paired intervals resample entire prompts 5,000 times. The three outputs of a prompt always stay together.
- These local checks measure specific formatting and wording requirements. They do not run the full official scorer, check the facts or judge prose quality. The accepted edit can still lose a check that the planner never identified. Prompt files, drafts and scores belong outside the public tree.

| Split | Direct | Apply suggestions | After revision | Conditions met after revision |
| --- | ---: | ---: | ---: | ---: |
| Earlier 48 | 33/48 | 34/48 | 36/48 | 89/103 |
| Additional 67 | 44/67 | 46/67 | 49/67 | 131/150 |

On the additional set, the planner proposed checks on 61 prompts, attempted ten edits and kept four. Eleven final drafts reached the token limit. Ten requests gained a full pass over direct generation and five lost one. The estimated change was +7.5 percentage points, with a paired 95% interval from −4.5 to +17.9 points. That range includes zero. In the earlier set six gained a pass and three lost one. Review the suggested checks before applying them. There is no Pythia comparison in this experiment.

### A longer answer and a fresh draft

Studio keeps the first draft available. **Continue** extends an answer that reached its token budget. If a passage loops, the **fresh draft** action gives the original request and its checks to the instructor again. The repeated text stays out of that context. This is a separate, user-requested answer. The warning looks at the end of the draft and can flag deliberate refrains. A clean ending is no guarantee that the answer is useful.

Run these checks on the same two study directories after completing the comparison above.

```sh
set -e
umask 077
for split in prior fresh
do
    flag=""
    if [ "$split" = prior ]; then flag=--prior; fi
    work="runtime/brief-study/$split"
    node scripts/brief-continue.mjs "$work"
    python3 -B scripts/length_scores.py --work "$work" $flag
    node scripts/restart.mjs "$work"
    python3 -B scripts/length_scores.py --work "$work" $flag --restarts
done
```

The continuation experiment gave **every** clipped answer another 768 tokens, including looping drafts. No answer was selected using a held-out score. On the 67 additional prompts the number of direct answers passing every check rose from 44 to 52. Unfinished direct answers fell from 11 to 2. With planning and revision, complete passes rose from 49 to 52 and unfinished answers fell from 11 to 4. The mean repetition score increased in both groups of extended answers. On the earlier 48, all three continuations stayed unfinished. The additional token budget costs time and can prolong a loop.

Restarts are a development diagnostic. We used the failures in these same sets to improve the warning and the rewrite. Always inspect both drafts. Short repeated letters can satisfy literal counts while contributing nothing to the substance of an answer. Both experiments save their original and changed scores separately from the matched engine comparison.
