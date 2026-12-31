# How often did a model quote the right answer?

This page preserves the 0.27 reading studies and the browser catalog. See [the 0.28 document test](document-check.md) for the dedicated phrase reader, the updated Qwen path and Pythia 1.9.0 on different questions.

**Use source search first.** Open the cited paragraph, especially for numbers and names. The optional Reader adapter answered less often when the evidence was missing. It also missed some questions the original model got right. In a separate CPU test on different questions, the adapter scored higher than its base.

[96 browser questions](#browser-questions) · [72 CPU questions](#cpu-questions) · [Six browser models](#six-browser-models) · [Training and selection](#choosing-a-checkpoint) · [Reproduce](#reproduce-the-reader) · [Try it in Library](library.md)

## Browser questions

We selected one reading adapter, froze the choice and tested 32 more questions each in English, Indonesian and Korean. We used Qwen2.5 0.5B Instruct Q4_K_M in Chrome WebGPU on one Apple silicon Mac. Both runs used the same search results, display rules and 128-token limit. The trained run used the browser's own ZIP-to-GGUF conversion.

| Language | Asked | Answer available | Base exact | Reader exact | Base span | Reader span |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| English | 32 | 29 | 9 | 10 | 13 | 14 |
| Indonesian | 32 | 28 | 12 | 7 | 12 | 11 |
| Korean | 32 | 25 | 9 | 4 | 9 | 7 |
| **Total** | **96** | **82** | **30** | **21** | **34** | **32** |

Both answered 14 questions exactly. Qwen alone answered 16 more, Reader alone answered 7 more and both missed 59. Qwen displayed 69 replies and Reader displayed 55. The largest losses in exact matches were in Indonesian and Korean.

We then removed the correct paragraph and every other excerpt containing an annotated answer, ignoring case. On 38 questions nothing remained and neither model ran. Among the **58 questions with other passages**, the base still displayed 34 answers and Reader displayed 6. Neither answered the removal cases exactly. Alternative wording may be possible, so this check measures the tendency to answer after removal. It cannot identify every unsupported claim.

### Reading the scores

- **Available** means at least one retrieved excerpt from the annotated paragraph contains an accepted answer.
- **Displayed** counts replies that pass the Library checks. When text fails a check, the interface still offers the original excerpts.
- **Span** requires a displayed reply and one of its cited excerpts from that paragraph to contain the same annotated answer, ignoring case. The rest of the sentence may be wrong.
- **Exact** also requires the whole displayed reply to match an annotation after lowercasing, trimming spaces and removing one final full stop, question mark or exclamation mark. A missing reply counts as a miss. This can reject good paraphrases.

The [passage search study](retrieval.md) uses 3,454 questions in nine languages. Its search score is separate from these generation results.

## CPU questions

On a fifth set we used 24 new questions per language from distinct articles. The two CPU engines received the same Qwen2.5 0.5B Instruct weights, chat formatting, question and excerpts. The same Spyrm display checks scored their replies. Up to two passages were supplied per question. Search returned no passages seven times. Those seven count as misses for every model. A reference answer from the right paragraph was available 53 times.

| Runtime | English exact | Indonesian exact | Korean exact | Total exact | Span | Displayed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Pythia 1.6.0 CPU | 11 | 10 | 7 | 28/72 | 30 | 56 |
| Spyrm MLX CPU | 12 | 11 | 6 | 29/72 | 30 | 58 |
| Spyrm MLX CPU with Reader | 14 | 12 | 7 | 33/72 | 35 | 46 |

The **one-answer difference** between the two unmodified engines is small. They disagreed on exact-match status for only three questions. Reader had extra task-specific training. This comparison uses Spyrm retrieval for both engines. It does not evaluate Pythia's document import, search, interface or end-to-end speed.

We used the verified [Pythia 1.6.0 CLI](https://github.com/PythiaLearning/pythia/releases/tag/v1.6.0) with greedy generation, no repetition penalty, a cap of 128 tokens and seed 42. We checked that it echoed the complete prompt before scoring the suffix. Spyrm used greedy MLX generation with the same cap. Each invocation of the Pythia CLI handled one example. Spyrm processed a batch of independent prompts. [Per-question results](reader-cpu.json) contain input digests and flags, with no raw questions, replies or documents.

### Separate instructor check

On those same 72 questions, the larger, unmodified [Qwen3.5 4B instructor](field-lab.md) displayed 51 replies, had 44 span hits and scored **36 exact**. It got 13 in English, 11 in Indonesian and 12 in Korean. The local llama.cpp runtime used its usual assistant prefix, temperature 0.18, seed 42 and Metal offload. The model, runtime and decoding settings differ from the smaller CPU models. The [instructor records](reader-instructor.json) include the input digest before the instructor's additional prefix. The optional instructor needs its own weights and installation.

## Six browser models

[Open the comparison in a running lab](http://127.0.0.1:4937/library#model-study). Filter the question language and choose what to sort by. Selecting a model name moves to its download. Opening this table downloads only the [recorded measurements](../public/model-study.json).

The six catalog files answered the same 72 questions as the CPU trial, 24 per language. We used the browser worker with Chrome WebGPU on one Apple silicon Mac. Each file ran with its own chat template and quantization, without an adapter. There was no prior chat history. The output limit was 128 tokens.

| File | EN | ID | KO | Exact | Available | Displayed | Still answered | First | Median |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen2.5 1.5B | 12 | 10 | 9 | 31/72 | 53 | 45 | 9/41 | 12.7 s | 900 ms |
| Qwen3 1.7B | 11 | 9 | 11 | 31/72 | 53 | 45 | 8/41 | 24.6 s | 1077 ms |
| Qwen2.5 0.5B | 11 | 11 | 6 | 28/72 | 53 | 54 | 25/41 | 5.9 s | 293 ms |
| Qwen3 0.6B | 9 | 8 | 4 | 21/72 | 53 | 38 | 17/41 | 7.6 s | 469 ms |
| SmolLM2 135M | 0 | 0 | 1 | 1/72 | 48 | 9 | 11/41 | 1.9 s | 603 ms |
| SmolLM2 360M | 0 | 0 | 0 | 0/72 | 48 | 7 | 5/41 | 4.7 s | 734 ms |

EN, ID and KO count exact answers with a correct citation in English, Indonesian and Korean. All models got the same search results, up to two excerpts of 460 characters. The SmolLM2 template clips each to 310 characters, leaving the annotated answer available in 48 cases. The other four models had 53. All seven empty searches count as misses.

For **Still answered**, we started a separate run without the annotated paragraph or any other passage containing an accepted answer. Of the 72 questions, 41 retained other excerpts. A low count can mean a model rarely produces a usable response, even with evidence. Compare it with the exact and displayed counts.

**First** includes model verification and startup for the first question, in seconds. **Median** is the time to finish one model request, in milliseconds rounded to the nearest integer. It includes replies that the interface withheld. We excluded the first request for each file and the seven searches with no excerpts. Each median therefore uses 64 measurements. Language filters take a subset of those same requests. These short answers can differ in length. Times depend on the computer, browser and other work running on the device. They exclude downloading the file, document indexing and search.

The differences are descriptive. These small samples, some shared prompts and a single device cannot establish an overall winner.

## Choosing a checkpoint

The data comes from [TyDi QA](https://github.com/google-research-datasets/tydiqa), secondary task. We used the upstream training split to prepare a small local lesson. We excluded any training row sharing a normalized title, question or context with the validation split and retained at most one example per normalized title. A separate portion of the training split selected the epoch by validation loss. The validation split supplied all evaluation questions.

For each language, take the [evaluation partition](retrieval.md) and sort by the SHA-256 of `Spyrm27/` followed by the original question. Offsets start at zero.

| Offsets | Use |
| --- | --- |
| 0–23 | First comparison. SmolLM2 135M got 1 exact and 7 span hits in 72 questions. Qwen2.5 0.5B got 20 and 22. |
| 24–47 | The Qwen base scored 20 exact and 23 span hits. A random distractor recipe scored 24 and 29. A neighboring passage recipe scored 24 and 31. |
| 48–79 | Compare the neighboring passage recipe with two versions trained to decline questions when evidence is absent. The 96 questions were reused for selection. |
| 80–111 | Final 96-question browser check. All questions were new to generation. Eight shared a context with earlier questions. |
| 112 onward | Separate CPU, instructor and catalog checks. Skip normalized questions, titles and contexts already seen in the earlier samples or previously selected for this group. Take 24 per language. |

All these questions had already contributed to retrieval measurement. Prior exposure during base model training is possible. These small slices cannot establish general quality across documents or languages.

### Calibration results

| Recipe | Exact out of 96 | Span | Replies after removal | Exact minus replies after removal |
| --- | ---: | ---: | ---: | ---: |
| Base | 25 | 30 | 32 | −7 |
| Neighboring passages | 35 | 46 | 38 | −3 |
| Balanced pairs | 28 | 40 | 4 | 24 |
| Mixed pairs | 30 | 42 | 9 | 21 |

After removal, 59 questions still had excerpts. We chose **balanced pairs** by giving a correct exact answer and withholding a reply after removal equal weight. This is a preference for caution. The 35 exact answers belong to a different checkpoint and the calibration sample. [Phase counts, inputs and weights](reader-lesson.json) include the paired outcomes for each language. The original selection sample is stored under `confirmation` and `removed`. The last browser sample is under `holdout`.

## Reproduce the reader

Use [MLX](mlx.md), Python 3.12 with `pyarrow==22.0.0`, Node.js 22+, Chrome WebGPU and `playwright-core@1.66.1`. Install the [pinned Qwen base](accelerators.md). Put the [training data](https://huggingface.co/datasets/google-research-datasets/tydiqa/resolve/da78f23f9119363459acbaf46bf89426ff26c259/secondary_task/train-00000-of-00001.parquet) and [validation data](https://huggingface.co/datasets/google-research-datasets/tydiqa/resolve/da78f23f9119363459acbaf46bf89426ff26c259/secondary_task/validation-00000-of-00001.parquet) outside the source tree as `tydi-train.parquet` and `tydi-validation.parquet`. The scripts check the digests. Follow the [upstream terms](../THIRD_PARTY.md).

Run these commands from the source root. Use a fresh output directory. Supply the exact Qwen2.5 0.5B GGUF in the [Library catalog](library.md#run-a-model) for the browser check.

```sh
data=/path/to/data
d=/path/to/new-lesson
gguf=/path/to/qwen05.gguf
python -B scripts/reader_lesson.py "$data" "$d" --contrasts --per-language 416
python -B scripts/generate.py train --base runtime/qwen2.5 \
  --train "$d/train.jsonl" --validation "$d/validation.jsonl" --out "$d/adapter" \
  --device gpu --epochs 2 --lr 0.00014 --warmup 36 --schedule cosine --batch 4 \
  --layers 16 --targets qv --rank 8 --scale 2 --seed 42
node --input-type=module -e 'import {adapterZip} from "./adapter-zip.mjs"; import {writeFileSync} from "node:fs"; const d=process.argv[1]; writeFileSync(d+"/Reader.zip",await adapterZip(d+"/adapter"),{flag:"wx"})' "$d"
python -B scripts/retrieve_check.py "$data/tydi-validation.parquet" \
  --gguf "$gguf" --comparison "$d/Reader.zip" --confirmation --holdout
```

Append `--control` for removal. Omit `--holdout` to use the calibration questions. Omit `--confirmation` as well for the 72 earlier selection questions. Omit `--comparison` and its path too for the first 72-question sample.

The balanced recipe presents each question with the right paragraph and again with that paragraph replaced by a distractor. The second target is `UNKNOWN`. The count and position of the excerpts vary. It trained on 2,496 rows with 96 validation rows. Validation loss dropped from 0.940 to 0.280 at epoch one and increased to 0.296 at epoch two. The selected adapter is the first checkpoint. The other recipes share the batch, rank, scale, targets, seed and schedule, and change the following options.

| Recipe | Data options | Layers | Epochs | Learning rate | Warmup steps |
| --- | --- | ---: | ---: | ---: | ---: |
| Random | `--per-language 120` | 12 | 3 | 0.00016 | 12 |
| Neighbors | `--neighbors --per-language 384` | 14 | 3 | 0.00012 | 24 |
| Mixed | `--mixed --per-language 480` | 16 | 1 | 0.00016 | 25 |

### Repeat one catalog row

Download a file from the [pinned catalog](library.md#run-a-model). Use the validation parquet file, Python with pyarrow, Node.js, Chrome WebGPU and playwright-core as above. This step uses neither the training file nor MLX. Replace the file path to check a different model.

```sh
python -B scripts/reader_cpu.py --data "$data" --gguf /path/to/qwen05.gguf
```

The command verifies the weight file and runs the main and removal tests separately. Each item records a language, answer category, control category, evidence availability and elapsed milliseconds. An empty entry means no passage was available. A held reply means a model ran but the interface did not display an answer. The [recorded rows](../public/model-study.json) omit the text of the questions, excerpts and responses. The cohort digest covers the ordered prompt hashes in [the CPU record](reader-cpu.json). Templates and excerpt lengths can vary by model.

### Repeat the CPU and instructor checks

Use a verified local CLI. The CPU check passes excerpts of the public dataset as command-line arguments to Pythia. They can be visible to other processes. Use these scripts only for this public test. The instructor command is optional and uses a separate [llama.cpp setup](mlx.md). The measured build was 12110.

```sh
python -B scripts/reader_cpu.py --data "$data" --base runtime/qwen2.5 \
  --pythia /path/to/pythia --adapter "$d/adapter"
python -B scripts/reader_cpu.py --data "$data" --instructor runtime/qwen3.5.gguf
node --test tests/reading-report.test.mjs
```

The last command checks the recorded counts offline. Different devices and kernels can change predictions. This repository contains no reader weights or copies of the TyDi files.

## Try your own question

In **Library → Models**, open the matching browser GGUF, attach your `Reader.zip` and return to **Chat**. Add a text document, ask a factual question and use **Compare → Without LoRA**. For private native inference, set `SPYRM_LIBRARY_READER` to the absolute path of your trusted adapter directory before starting a lab with Qwen configured. Choose **Spyrm Reader**. Its loader verifies the files against the base. The adapter is separate from scheduled training and visitor models.
