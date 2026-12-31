# How well does the Places router handle Indonesian and English?

[The new four-language checkpoint](places-model.md) runs alongside the original gallery models. The historical results below refer to two earlier English checkpoints.

**Start with correct routes.** A model that sends everything to a person gets 30 of the 80 decisions right and routes **zero** of the 50 supported requests. In this check, both saved models did exactly that in Indonesian.

**Ringkasan Bahasa Indonesia.** Kedua model yang diuji meminta tinjauan manusia untuk seluruh 80 pesan Indonesia. Dari 50 permintaan yang seharusnya mendapat kategori, tidak satu pun berhasil diarahkan. Untuk bahasa Inggris, hasilnya 23/50 dan 20/50. Keduanya hanya mengenali 1 dari 10 permintaan petunjuk arah dalam bahasa Inggris. Hasil ini hanya berlaku untuk dua model dan contoh di bawah. Jangan gunakan keduanya untuk meneruskan pesan secara otomatis. Jika hasilnya **Perlu ditinjau**, minta orang membaca pesan, menanyakan detail yang kurang, lalu memilih tujuan yang sesuai.

## What the check measures

[Places 01](../public/places-check.mjs) pairs 80 Indonesian messages with 80 English counterparts by case ID. Each language is scored separately on the same selected model files. The first restaurant pair reproduces the reported example. The other 79 pairs were written for this diagnostic before scoring. They include everyday phrasing, Indonesian abbreviations, mixed vocabulary and similar words used with different intentions. These are illustrative examples. No customer logs were sampled.

| Per language | Expected decision |
| --- | --- |
| 10 place searches | `SearchPlace` for a category or nearby options |
| 10 requests for directions | `GetDirections` for routes, turns and public transport |
| 10 place details | `GetPlaceDetails` for information about a particular venue |
| 10 weather questions | `GetWeather` |
| 10 requests to reserve a table | `BookRestaurant` |
| 15 ambiguous messages | Review. Ten lack context and five combine or alternate between tasks. Ask what the sender wants first. |
| 15 other requests | Review. Orders, transport bookings, reminders and other requests need a different workflow. |

This policy assigns one route per message. A direction request with a known destination can have a clear intent even if the route itself needs more details. In the JSON, `expected: "oos"` means a human should review the message. The `kind` field distinguishes ambiguous from outside cases. The raw model returns the same `oos` decision for both. It cannot tell you why a person needs to review it.

The examples are separate from model selection, training, validation and [Field 01](field-tests.md). Automated tests check normalized text against the five Field 01 packs and the three bundled datasets. They cannot exclude overlap with every externally discovered dataset or paraphrase. The diagnostic is public and small. Its mix of labels is deliberate and its expected decisions depend on this policy. Two translations of the same case are paired observations. Avoid combining them as independent evidence or adjusting thresholds to these examples.

## One recorded comparison

The columns follow the two JSON files below. The gallery rotates, so a new selection can yield different results. This run used the existing [Places data source](discovery.md), derived from the Sonos NLU Benchmark. The thresholds stayed at 0.51 for A (Drift, Mixed, cycle 123) and 0.56 for B (Mist, Words, cycle 1150). The original validation counts were 46/54 and 44/54. Those counts helped select models on a different set of messages.

| Measure | Indonesian A | Indonesian B | English A | English B |
| --- | ---: | ---: | ---: | ---: |
| Supported messages routed correctly | 0/50 | 0/50 | 23/50 | 20/50 |
| Supported messages held for review | 50/50 | 50/50 | 25/50 | 29/50 |
| Supported messages sent to a wrong label | 0/50 | 0/50 | 2/50 | 1/50 |
| Ambiguous messages held for review | 15/15 | 15/15 | 10/15 | 10/15 |
| Other requests mistakenly forwarded | 0/15 | 0/15 | 5/15 | 2/15 |
| All correct decisions including expected reviews | 30/80 | 30/80 | 43/80 | 43/80 |

| Correct routes by intent | Indonesian A | Indonesian B | English A | English B |
| --- | ---: | ---: | ---: | ---: |
| Search | 0/10 | 0/10 | 3/10 | 3/10 |
| Directions | 0/10 | 0/10 | 1/10 | 1/10 |
| Place details | 0/10 | 0/10 | 3/10 | 2/10 |
| Weather | 0/10 | 0/10 | 6/10 | 4/10 |
| Restaurant booking | 0/10 | 0/10 | 10/10 | 10/10 |

Both models labeled “Where is the nearest restaurant?” as a place search and held “Di mana restoran terdekat?” for review. In the ten English directions cases, each held eight and sent “Which bus should I take from campus to the terminal?” to Weather. Even the same overall 43/80 hides differences in missed and incorrectly forwarded messages.

## Repeat with exported checkpoints

Choose **Places & directions** in Playground. To compare older models, select both manually from the gallery if available. The current A selection starts with a separate multilingual model. Download the JSON files for A and B and keep them in display order. From the project root with Node 22 or later, run the following commands offline.

```sh
node scripts/places-check.mjs id model-a.json model-b.json > places-id.json
node scripts/places-check.mjs en model-a.json model-b.json > places-en.json
node scripts/field-test.mjs places model-a.json model-b.json > field-01.json
```

Each file lists the expected label, actual routes, counts and SHA-256 digests of the parsed models and examples serialized as compact JSON. A single model also works. Compare the model digests before expecting the same numbers. The checkpoint files are separate from this guide. Without the original exports you can run the check on your own models, but exact reproduction requires matching files.

| Item | SHA-256 |
| --- | --- |
| A | `84377deba6cf144845ab369f5d3b9f276ee7d685efaac6f4bcf7d84c5745fd73` |
| B | `a67ddabe78230f2b69a284d3252234950c601e7ef58c97472a7b7424007abd89` |
| Places 01 Indonesian | `50c91d60a1902403ffab4795c1e65f4bfba2f4c01137e9bffe107d0863b2ed7b` |
| Places 01 English | `344564e18c63f039651fcf08bb20cac94126d5f7f30131ecc29bc1518519bc89` |

On the separate 24 English Field 01 examples, these files reproduced 14/24 and 15/24 correct decisions. Each correctly routed 8/16 supported requests. Keep those results separate from Places 01.

## Evaluate your own messages offline

For a more realistic check, pick a fresh, representative sample that you have permission to use. Remove identifying details first. Have reviewers agree on each label before testing. Keep development examples and training data out of this sample. Save each language in a separate JSON file outside the repository and any web directory. A file can contain 1 to 5,000 unique pairs of message and expected group. Each message can use up to 512 UTF-16 code units. Each input file has a 16 MiB limit. Word normalization ignores case and punctuation for duplicate detection.

```json
[
  ["Dari halte ke klinik jalan lewat mana?", "GetDirections"],
  ["Yang tadi aja deh.", "ambiguous"],
  ["Belikan pulsa untuk nomor saya.", "outside"]
]
```

Use the five intent names in the table, `ambiguous` or `outside`. The CLI rejects `oos` in this input so that reviewers must distinguish those two reasons. This three-row file only illustrates the format.

```sh
node scripts/places-check.mjs local /path/to/private-cases.json model-a.json model-b.json
```

Local mode prints counts and model identifiers, omitting messages, per-case routes, paths and the case-file digest. The command reads local files and runs inference without a network service. The original files remain on your machine. Protect them and any small-group counts that could identify individuals. A denominator of zero means the category was untested. Before connecting a router to a real queue, compare its suggestions with human decisions and inspect errors by language and intent. Route uncertain cases and disagreements to people. No command here sends messages, finds venues or places orders.
