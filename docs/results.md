# Spyrm and Pythia on the same questions

Both engines started from Qwen2.5-0.5B-Instruct. This comparison uses the original Pythia 1.3.1 CPU program, the native Spyrm CPU path and seeds 42 and 91. No instructor, answer repair or private lab inputs were used. See the [method and data sources](field-benchmark.md).

Run `npm run --silent results` to rebuild these tables offline. The command validates saved evidence and reads scores without running inference. Use `npm run compare -- field` after setup to repeat the Field experiment.

## Checkpoints from the lab

Each row answers the same 592 questions without help. **Selected** means the agent kept the adapter after a local review. **Trial** shows its latest attempt when no adapter passed. These scores do not choose checkpoints. The rows below are separate from the engine comparison.

| Model | Cycle | Status | Catalog | Instructions | Last number | Extracted lists | Reading | Writing | Dialogue |
| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Base | – | Frozen | 0/112 | 6/48 | 84/192 | 11/32 | 48/128 | 46/48 | 32/32 |
| Echo | 55 | Selected | 64/112 | 8/48 | 84/192 | 12/32 | 55/128 | 45/48 | 30/32 |
| Pip | 71 | Selected | 64/112 | 6/48 | 87/192 | 12/32 | 58/128 | 47/48 | 32/32 |
| Mist | 148 | Trial | 1/112 | 6/48 | 82/192 | 11/32 | 48/128 | 47/48 | 32/32 |
| Zip | 119 | Selected | 53/112 | 7/48 | 83/192 | 12/32 | 54/128 | 47/48 | 32/32 |
| Drift | 44 | Selected | 1/112 | 6/48 | 84/192 | 12/32 | 48/128 | 48/48 | 32/32 |
| Kip | 151 | Trial | 0/112 | 5/48 | 90/192 | 11/32 | 49/128 | 47/48 | 32/32 |

Catalog accepts equivalent structured fields. Each instruction prompt must pass every implemented check. A correct final number does not establish correct reasoning. **Writing and dialogue** measure length, repetition and stray control text. [Read actual answers blind](reading-room.md) to judge the writing.

## Native CPU comparison

The frozen column gives one result per engine, shown once when equal. For different baselines the order is Spyrm then Pythia. Trained columns pool both seeds, plus all six mixtures in the study of the first training mixtures. Repeats share the same questions. **Units** counts the groups used in the paired resampling such as an artwork or a question.

Differences use Spyrm minus Pythia with paired 95% intervals. Positive percentage points favor Spyrm on counts. For **loss ↓**, values are mean reference loss per token across runs, and negative differences favor Spyrm. An interval crossing zero leaves the direction uncertain. Language matching is a detector result. None of these measures alone ranks overall writing quality. Do not sum rows across tasks.

### [Field](../public/field-benchmark.json)

| Check | Units | Frozen | Spyrm | Pythia | Difference [95% interval] |
| --- | ---: | ---: | ---: | ---: | ---: |
| Catalog briefs | 24 | 0/48 | 96/96 | 94/96 | +2.08 [0.00, +5.21] pp |
| Writing · loss ↓ | 24 | 2.45168 | 2.33941 | 2.34216 | -0.00275 [-0.00599, +0.00026] |
| Multiple instructions | 24 | 4/24 | 10/48 | 8/48 | +4.17 [0.00, +12.50] pp |
| Word problems · strict | 64 | 0/64 | 49/128 | 46/128 | +2.34 [-6.25, +10.94] pp |
| Word problems · final number | 64 | 19/64 | 49/128 | 46/128 | +2.34 [-6.25, +10.94] pp |
| Dialogue · loss ↓ | 16 | 2.10841 | 2.02160 | 2.02322 | -0.00162 [-0.00368, +0.00069] |

### [Transfer](../public/transfer-benchmark.json)

| Check | Units | Frozen | Spyrm | Pythia | Difference [95% interval] |
| --- | ---: | ---: | ---: | ---: | ---: |
| Catalog briefs | 32 | 0/64 | 126/128 | 125/128 | +0.78 [0.00, +2.34] pp |
| Writing · loss ↓ | 16 | 2.89674 | 2.78371 | 2.78173 | +0.00198 [+0.00110, +0.00313] |
| Multiple instructions | 24 | 2/24 | 3/48 | 4/48 | -2.08 [-6.25, 0.00] pp |
| Word problems · strict | 128 | 0/128 | 79/256 | 83/256 | -1.56 [-5.86, +2.73] pp |
| Word problems · final number | 128 | 31/128 | 79/256 | 84/256 | -1.95 [-6.64, +2.73] pp |
| Dialogue · loss ↓ | 16 | 2.01717 | 1.96130 | 1.96038 | +0.00092 [-0.00056, +0.00284] |

### [Lists](../public/lists-benchmark.json)

| Check | Units | Frozen | Spyrm | Pythia | Difference [95% interval] |
| --- | ---: | ---: | ---: | ---: | ---: |
| List contents | 16 | 5/16 | 10/32 | 11/32 | -3.13 [-9.38, 0.00] pp |
| List format | 16 | 6/16 | 19/32 | 21/32 | -6.25 [-15.63, 0.00] pp |

### [Passages](../public/passages-benchmark.json)

| Check | Units | Frozen | Spyrm | Pythia | Difference [95% interval] |
| --- | ---: | ---: | ---: | ---: | ---: |
| Indonesian | 32 | 12/32 | 36/64 | 38/64 | -3.13 [-10.94, +4.69] pp |
| Korean | 32 | 4/32 | 29/64 | 30/64 | -1.56 [-7.81, +4.69] pp |
| Two articles | 32 | 13/32 | 27/64 | 29/64 | -3.13 [-10.94, +4.69] pp |
| Compare facts | 32 | 19/32 | 37/64 | 38/64 | -1.56 [-7.81, +4.69] pp |

### [First training mixtures](../public/members-benchmark.json)

| Check | Units | Frozen | Spyrm | Pythia | Difference [95% interval] |
| --- | ---: | ---: | ---: | ---: | ---: |
| Long-form writing · loss ↓ | 8 | 2.73298 | 2.72361 | 2.72363 | -0.00002 [-0.00017, +0.00015] |
| Long-form writing · prose checks | 8 | 6/8 | 59/96 | 65/96 | -6.25 [-16.67, +4.17] pp |
| Indonesian | 32 | 12/32 | 173/384 | 172/384 | +0.26 [-1.04, +1.82] pp |
| Korean | 32 | 4/32 | 44/384 | 39/384 | +1.30 [0.00, +3.65] pp |

### [Worked solutions](../public/steps-benchmark.json)

| Check | Units | Frozen | Spyrm | Pythia | Difference [95% interval] |
| --- | ---: | ---: | ---: | ---: | ---: |
| Short practice · final number | 128 | 62/128 | 83/256 | 97/256 | -5.47 [-10.94, -0.78] pp |
| Short practice · strict | 128 | 0/128 | 82/256 | 97/256 | -5.86 [-10.94, -1.17] pp |
| Explanations · final number | 128 | 62/128 | 100/256 | 90/256 | +3.91 [-0.78, +8.59] pp |
| Explanations · strict | 128 | 0/128 | 100/256 | 90/256 | +3.91 [-0.78, +8.59] pp |
| Equations · final number | 128 | 62/128 | 55/256 | 54/256 | +0.39 [-2.34, +3.52] pp |
| Equations · strict | 128 | 0/128 | 53/256 | 54/256 | -0.39 [-2.73, +2.34] pp |

### [Nine languages](../public/languages-benchmark.json)

| Check | Units | Frozen | Spyrm | Pythia | Difference [95% interval] |
| --- | ---: | ---: | ---: | ---: | ---: |
| Reference · loss ↓ | 108 | 2.49195 | 2.39396 | 2.39375 | +0.00021 [-0.00094, +0.00141] |
| Detected language matches | 108 | 97/108 | 186/216 | 184/216 | +0.93 [-0.93, +3.24] pp |

### [Longer writing](../public/notebooks-benchmark.json)

| Check | Units | Frozen | Spyrm | Pythia | Difference [95% interval] |
| --- | ---: | ---: | ---: | ---: | ---: |
| Reference · loss ↓ | 24 | 1.99915 | 1.99496 | 1.99543 | -0.00047 [-0.00065, -0.00031] |
| Detected language matches | 24 | 23/24 | 46/48 | 46/48 | 0.00 [0.00, 0.00] pp |

The worked-solutions study reuses four trained Transfer checkpoints as a control. It has its own test questions. The strict math check also requires exactly one final answer in the specified format. The study of the first training mixtures reuses the Indonesian and Korean questions from Passages. See [the full procedure](field-benchmark.md) for overlap and uncertainty.
