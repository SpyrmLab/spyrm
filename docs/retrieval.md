# Finding an answer in a document

**2,482 of 3,454 questions** had an annotated answer in the first returned excerpt from the correct paragraph. **2,935** had one in the first four. For Indonesian, 330 of 380 questions met the second test. For 108 questions the index returned no excerpts even though each had an answer.

These [0.28 measurements](retrieval-28.json) use the same questions and source hashes as [0.27](retrieval.json). This retrieval test uses original text in the language of the question. It excludes model generation, OCR, PDF layout and remote services.

| Language | Questions | First in 0.27 | First in 0.28 | First four in 0.27 | First four in 0.28 | No result in 0.28 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Arabic | 616 | 451 | 491 | 534 | 561 | 4 |
| Bengali | 73 | 48 | 48 | 63 | 65 | 0 |
| English | 302 | 221 | 235 | 258 | 266 | 7 |
| Finnish | 552 | 399 | 411 | 477 | 499 | 12 |
| Indonesian | 380 | 261 | 278 | 310 | 330 | 25 |
| Korean | 203 | 143 | 145 | 175 | 183 | 0 |
| Russian | 544 | 359 | 362 | 402 | 411 | 38 |
| Swahili | 344 | 202 | 204 | 254 | 268 | 22 |
| Telugu | 440 | 304 | 308 | 351 | 352 | 0 |
| **All** | **3,454** | **2,388** | **2,482** | **2,824** | **2,935** | **108** |

The [document test](document-check.md) measures answers and citations separately. It includes questions with the answer removed. See the [older browser study](reader-lesson.md) for the six optional downloads.

## Method

Start with the [TyDi QA secondary validation data](https://huggingface.co/datasets/google-research-datasets/tydiqa/tree/da78f23f9119363459acbaf46bf89426ff26c259/secondary_task) from the [original project](https://github.com/google-research-datasets/tydiqa). Each language has a separate index. Exact duplicate paragraphs share a hash and index position. Assign each paragraph to one of ten documents using the last six hex digits of its SHA-256, read as an integer modulo ten. Keep each paragraph as a logical line and let the production [library search](../public/library/evidence.mjs) divide long lines into excerpts.

Use the first eight hex digits of the paragraph hash, read as an integer modulo three, to split questions. Zero gives 1,623 development questions for testing ranking changes. One and two give the 3,454 questions above. Both sets of paragraphs are searchable. A matching excerpt must come from the original paragraph and contain a nonempty annotated answer verbatim. An answer in a different paragraph is a miss. Counts include repeated topics and multiple questions on the same paragraph.

This split is specific to document search. Other historical experiments use parts of the same upstream validation data. This is an internal check, with no claim that model pretraining or other Spyrm work excluded these articles. Every question in this check is answerable. False matches on absent facts need independent testing.

## Reproduce offline

Use Node.js 22 or newer and Python 3.12 with `pyarrow==22.0.0`. Download the [pinned validation file](https://huggingface.co/datasets/google-research-datasets/tydiqa/resolve/da78f23f9119363459acbaf46bf89426ff26c259/secondary_task/validation-00000-of-00001.parquet) separately. Keep the data out of the source tree. From the source root, run the commands below with the actual file path.

```sh
python3 -B scripts/retrieve_check.py /path/to/validation-00000-of-00001.parquet > results.json
diff -u docs/retrieval-28.json results.json
```

The [reader](../scripts/retrieve_check.py) verifies size and digest before parsing. It sends the selected records to a [Node scorer](../scripts/retrieve_check.mjs) over a local pipe. The [expected file](retrieval-28.json) holds only aggregate measurements and source identity. Pass `--development` to inspect the development split separately.
