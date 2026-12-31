# Does a better validation score carry over?

[Every prompt and prediction](cpu-followup.json) · [Original comparison](transfer-results.md) · [Training options](generative.md#structured-answers)

A constant learning rate got all 24 validation examples right in one run. Both schedules then gave exactly 125 correct answers on a further 144 attempts. We kept the Structured preset unchanged.

## A new set for the two hardest tasks

We wrote 24 additional English tickets and 24 additional English travel queries separately from the model runs. These are synthetic examples, including the travel queries. The evaluation covers four ticket desks and eight known travel intents, with six or three questions per class respectively. We used no visitor messages. All prompts are distinct from the earlier training, validation and evaluation sets. Three seeds repeat each prompt, so the sample size is **48 distinct messages**.

| SmolLM2 135M · CPU | Tickets /72 | Travel /72 | Seed 42 /48 | Seed 91 /48 | Seed 137 /48 | Total /144 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Spyrm Structured | 62 | 63 | 40 | 43 | 42 | 125 |
| Spyrm constant | 61 | 64 | 40 | 44 | 41 | 125 |
| Langrad 0.12.0 | 62 | 60 | 41 | 41 | 40 | 122 |

Three more correct answers is a narrow lead. A paired 95% bootstrap interval for Structured minus Langrad ranges from −2.78 to +6.94 percentage points. We used 10,000 draws, resampled the 24 prompts in each task separately and kept all attempts for a prompt together. We did not include a separate test of unknown or ambiguous requests. It cannot establish a general ranking.

On the earlier, broader [144-prompt study](transfer-results.md), the constant schedule matched 122/144 for tickets, 134/144 for travel and 144/144 for announcements. That totals 400/432, the same as Structured. Langrad led with 409/432 on that study. The extra prompts do not replace the earlier results.

## Protocol

We froze the constant candidate before scoring the extra prompts. On seed 42 we had compared the preset (22/24 correct on validation) with a constant rate of 0.0006 without warm-up (24/24) and two cosine schedules peaking at 0.0008 and 0.001 (23/24 each). The latter two used four warm-up steps. These figures cover tickets and travel only. They were used to choose a setting and should never be counted as test results.

We used [this revision](https://github.com/SpyrmLab/spyrm/tree/34618500920672bf63ce8665644e910cf4551ea5) on the same Mac and the same train and validation splits as the original study. The [training harness](../scripts/transfer.py) uses 48 training examples, 12 validation examples, 48 updates and greedy decoding with a 12-token budget. For the constant variant, replace `--warmup 4 --schedule cosine` with `--warmup 0 --schedule constant` in the SmolLM2 Structured recipe. No label constraints apply.

We trained 21 fresh adapters. The constant variant used the 48 prior prompts of each task plus any additional ones in one decoding call. The two new Structured runs per seed decoded only the additional prompts. Our [Langrad adapter](../scripts/three_way.py) uses the pinned upstream trainer. Langrad used the first 24 prior prompts followed by the additional 24 in each task. The repeated Langrad answers reproduced all 144 prior outputs byte for byte. Earlier Structured and Langrad results in the JSON come from the original study. No training run received test labels.

## Recount the exact matches

Run from the repository root using Python 3. The JSON preserves the expected text, raw answers and seed order. Only surrounding whitespace is ignored.

```python
import json
from pathlib import Path

data = json.loads(Path("docs/cpu-followup.json").read_text())
for split in ("prior", "additional"):
    rows = [r for r in data["prompts"] if r["split"] == split]
    for model in ("structured", "constant", "langrad"):
        hits = sum(answer.strip() == row["completion"].strip()
                   for row in rows for answer in row[model])
        print(split, model, hits, "/", len(rows) * len(data["seeds"]))
```
