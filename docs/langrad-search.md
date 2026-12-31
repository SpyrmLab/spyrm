# Spyrm and Langrad on the same inputs

**Spyrm found more answer passages overall. Both runtimes produced the same 24 short replies with the same model.** These are two independent CPU checks. We ran [Spyrm 0.29.0](https://github.com/SpyrmLab/spyrm/tree/a33e07ebb9ae2e02f00a617d58cdd8dbe688033f) and built [Langrad 0.12.0](https://github.com/useLangrad/langrad/tree/9f414b5baab5b1183fc83d925c64539da39b10b1) from source on the same Apple silicon Mac. The results cover the functions below. Training, end-to-end document chat, speed and desktop features require separate tests.

## Finding the source of an answer

We gave both retrievers 3,454 questions in nine languages. A hit requires a passage from the original paragraph containing a literal annotated answer. Each question counts once, including questions with no results.

| Metric | Spyrm | Langrad |
| --- | ---: | ---: |
| First passage contains the answer | 2,422 (70.1%) | 2,037 (59.0%) |
| Answer in the first four passages | 2,888 (83.6%) | 2,606 (75.4%) |
| No passage returned | 113 (3.3%) | 22 (0.6%) |

For the first four passages, both succeeded on 2,473 questions, only Spyrm on 415 and only Langrad on 133. Both missed 433. Langrad found more answers in the first four in Indonesian and Swahili. The English count was equal. Langrad also returned a result more often. Every question in this test has an answer, so it cannot tell us how well either system avoids false matches when a fact is missing.

| Language | Questions | Spyrm first | Langrad first | Spyrm first four | Langrad first four | Spyrm empty | Langrad empty |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Arabic | 616 | 482 | 444 | 560 | 515 | 4 | 0 |
| Bengali | 73 | 47 | 46 | 64 | 61 | 0 | 0 |
| English | 302 | 223 | 202 | 262 | 262 | 9 | 0 |
| Finnish | 552 | 404 | 326 | 494 | 432 | 12 | 1 |
| Indonesian | 380 | 269 | 244 | 319 | 326 | 26 | 0 |
| Korean | 203 | 145 | 98 | 184 | 117 | 0 | 20 |
| Russian | 544 | 350 | 271 | 402 | 349 | 38 | 1 |
| Swahili | 344 | 198 | 201 | 261 | 274 | 24 | 0 |
| Telugu | 440 | 304 | 205 | 342 | 270 | 0 | 0 |

### What each retriever saw

1. We reused the [TyDi QA](https://github.com/google-research-datasets/tydiqa) secondary validation split from our [earlier study](retrieval.md). Each language has a separate corpus. The first eight hex digits of the paragraph SHA-256, read as an integer modulo three, select questions. Zero is reserved for development. All 4,488 distinct source paragraphs remain searchable, including distractors from development. Some paragraphs support multiple questions. Spyrm has used this public dataset before.
2. We sorted paragraphs by digest. A shared splitter formed 6,962 passages of up to 480 Unicode code points, taking the last space from position 240 through 480 on nonfinal windows when possible, with a 64-character overlap. The splitter never reads the questions or annotations. Using these common boundaries changes the scores relative to the earlier study, which used Spyrm's own splitting and paragraph context.
3. We sent identical passage and question arrays to [Spyrm EvidenceIndex.lookup](../public/library/evidence.mjs) and [Langrad Library::find](https://github.com/useLangrad/langrad/blob/9f414b5baab5b1183fc83d925c64539da39b10b1/crates/office/src/research.rs#L369). Both rank up to four passages in a single corpus per language. We skipped file parsing, native document splitting and answer generation. Neither engine gets source labels or answer spans.
4. The [scorer](../scripts/langrad-search.py) validates the returned indices. The [Node adapter](../scripts/langrad-search.mjs) checks exact text preservation. The [record](langrad-search.json) contains paired counts, a digest of each shared request and a digest of the ordered index lists from both engines. A second run reproduced the record byte for byte.

## Generating a travel label on CPU

Both runtimes returned **14 correct labels out of 24**. All 24 generated strings matched byte for byte. This includes ten shared errors. The sample is small and the base model is identical, so this checks implementation agreement on one task.

The [travel check](../scripts/langrad-travel.py) uses the [existing CLINC150 sample](../datasets/travel.json) and the [fixed test selection](../scripts/benchmark.py). There are three requests per intent across eight intents. The system instruction lists the eight labels in alphabetical order. Each question starts with empty history. Both engines use the full [Qwen2.5-0.5B-Instruct checkpoint](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct/tree/7ae557604adf67be50417f59c2c2f167def9a775), greedy decoding, an eight-token output limit and no adapter. The [Rust chat engine](https://github.com/useLangrad/langrad/blob/9f414b5baab5b1183fc83d925c64539da39b10b1/crates/engine/src/chat.rs#L467) checks its chat template token IDs against the pinned tokenizer's encoding of each prompt sent to the [Spyrm MLX predictor](../scripts/generate.py). The scorer trims surrounding whitespace before checking exact labels. The [output digests](langrad-travel.json) use the untrimmed strings. A second run reproduced all 24 pairs.

## What ships with the comparison

The reports contain counts, flags and digests. The scripts build [Langrad](https://github.com/useLangrad/langrad/blob/9f414b5baab5b1183fc83d925c64539da39b10b1/LICENSE) locally. This comparison adds no upstream binaries, model weights, TyDi text or raw replies to the release. The existing Spyrm travel subset comes from [CLINC150](https://github.com/clinc/oos-eval) by [Larson et al. (2019)](https://aclanthology.org/D19-1131/), under [CC BY 3.0](../datasets/CLINC-LICENSE.txt). We took three test rows per selected travel intent and added a fixed prompt. See [dataset notes](../THIRD_PARTY.md#what-travels-with-the-source).

## Reproduce

We used Python 3.12.13, Node 24.24.0, Rust and Cargo 1.100.0 and two Cargo jobs. The scripts extract a pinned Git archive into a temporary directory and compile a small adapter there. The build uses Cargo's frozen mode. Prepare the source and dependency cache first. Review the pinned upstream code before building it. Use a fresh directory outside the Spyrm checkout for the clone, downloads and reports.

```sh
work="$(mktemp -d)"
export CARGO_BUILD_JOBS=2 CARGO_TARGET_DIR="$work/build"
git clone https://github.com/useLangrad/langrad.git "$work/langrad"
git -C "$work/langrad" checkout --detach 9f414b5baab5b1183fc83d925c64539da39b10b1
cargo build --manifest-path "$work/langrad/Cargo.toml" --release --locked -p office --lib
python3.12 -m venv "$work/venv"
py="$work/venv/bin/python"
"$py" -m pip install pyarrow==22.0.0
```

Download the [pinned parquet](https://huggingface.co/datasets/google-research-datasets/tydiqa/resolve/da78f23f9119363459acbaf46bf89426ff26c259/secondary_task/validation-00000-of-00001.parquet) as `$work/validation.parquet`. From the Spyrm source root, use the same shell for the remaining commands.

```sh
"$py" -B scripts/langrad-search.py "$work/langrad" "$work/validation.parquet" > "$work/search.json"
diff -u docs/langrad-search.json "$work/search.json"
```

For the optional travel check, download the eight files listed in [the model manifest](../scripts/setup-world.py) from the pinned Qwen revision into `$work/qwen`. The runner verifies their digests. On macOS the MLX runtime needs access to Metal at initialization even when inference uses the CPU. Floating-point differences on other systems may affect greedy decoding.

```sh
CARGO_PROFILE_RELEASE_DEBUG=0 cargo build --manifest-path "$work/langrad/Cargo.toml" --release --locked -p engine --lib
"$py" -m pip install -r scripts/mlx-requirements.txt
"$py" -B scripts/langrad-travel.py "$work/langrad" "$work/qwen" > "$work/travel.json"
diff -u docs/langrad-travel.json "$work/travel.json"
```
