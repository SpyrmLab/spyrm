
# Copy labeled fields into JSON

In [Echo Studio](http://127.0.0.1:4937/compose.html#brief), choose the base Qwen model and open the checks. Enable JSON. A simple input to try is

```text
Name: North Pier, Bay 2
Built: 1984
Inspected: 2021

Make a record with the pier name and its construction year.
```

- Enter `pier, year` in the box for ordered keys.
- Set the source labels to `Name, Built` and the numeric field to `year`.
- Use the original prompt language setting and write the draft.

Each source label must occur exactly once at the start of its own line, before a colon. Blank fields are rejected. You can supply up to six keys. The numeric selector is optional. It requires a finite JSON number rather than a quoted number. For literal copies of numbers use plain integers within the safe integer range. Keep codes with leading zeroes in quotation marks.

## What the checks tell you

The JSON count covers a parseable object with unique keys, exact order when keys were requested, and the selected number types. The copy count compares the text of the mapped fields with the source. Leading or trailing spaces inside a generated string count. A matching integer and the same digits in a string count as the same copy. The numeric check can still fail. For an otherwise valid object, a mismatch shows the input value and the generated value. These diagnostics leave the draft intact. They cannot detect a mislabeled source or a wrong choice of source field by the user.

When a parseable draft misses a mapped field, value, order or numeric type, open **View source fields as JSON**. Check the preview against your original labels. **Download source JSON** saves just the mapped values in the requested order and omits extra fields. The browser assembles this separate copy locally. It makes no inference request and leaves the model draft, text download and scores untouched. Values remain strings except for requested numeric fields. This option stays hidden for an invalid object, incomplete evidence or a requested number that would change its written form, such as `0004`.

For new responses with specified keys, the small MLX model uses [llguidance](https://pypi.org/project/llguidance/1.11.0/) to restrict the possible next tokens. The 4B instructor uses its own llama.cpp grammar. Only validated names and types are used to build these rules. Both models still have to choose the values. A limited token budget can end mid-record. On an older MLX installation without the pinned package the lab reports checks only. Rerun `python3 scripts/setup-mlx.py --install` to refresh the project environment. This feature is local and optional. A visitor never installs model packages.

## Two separate experiments

Start from the [private benchmark setup](field-benchmark.md#prepare-a-private-checkout). The frozen study reads the original [MoMA catalog](https://github.com/MuseumofModernArt/collection) at the revision in `scripts/world_data.py`. The additional Transfer experiment needs the four CPU checkpoints from `npm run compare -- transfer`. Keep the input and output directories private. With the default paths use

```sh
set -e
umask 077
p=runtime/venv/bin/python
out=runtime/comparisons
"$p" -B scripts/object_study.py --work "$out/objects"
"$p" -B scripts/object_transfer.py --work "$out/object-transfer" \
  --transfer "$out/transfer/work" --reference "$out/transfer/report.json" \
  --pythia runtime/pythia/target/release/pythia
```

Add `--plan` to verify the inputs without generating. The second command checks against the selected Transfer report. Omit `--reference` to require the exact weight hashes used in the bundled benchmark. The scripts refuse to reuse a work directory after a change to the pinned inputs. Each writes its own `report.json`.

We reserve 216 works from positions 1,025 through 1,240 of the filtered catalog. Earlier lessons use other records. The sampler excludes repeat titles and artist fields after normalization. Each work gets one short request in one of nine languages and three required fields. Every language has 24 works, eight per order. The record labels and Studio checklist stay in English. Values keep their source spelling. An answer gets exact credit only for all three values in the requested order and types. Even when a numeric-looking title allows a choice of types in Studio, this experiment requires a string. No field in the schema supplies an expected answer.

The frozen Qwen2.5-0.5B-Instruct comparison holds the prompt and greedy MLX decoder constant and switches the object constraint on or off. The second experiment measures two different questions.

1. How often do the unmodified native engines copy a full record under plain greedy decoding? Both use the same 128-token cap, base and inputs. We count the two frozen runs separately from the trained checkpoints.
2. How often do the same four **trained** adapters copy the record in a common constrained MLX decoder? To load a Pythia adapter in MLX, transpose its 192 factors and first check 24 unconstrained responses against Pythia for that seed. This replay is separate from native Pythia generation.

Both experiments use the **same** 216 works. A paired interval resamples records within each language 5,000 times, keeping both seeds together. The small language slices are diagnostics. These studies test transcription for supplied mappings. They cannot measure open-ended writing quality, independent schema discovery or reasoning in general.

## Results on the reserved works

The model must copy all three requested values into the right fields. The last column requires an exact record, including field order and types. Each row below uses the same frozen Qwen2.5-0.5B-Instruct weights.

| MLX on CPU | Valid JSON | Correct fields | Exact records |
| --- | ---: | ---: | ---: |
| Frozen · unconstrained | 26/216 | 76/648 | 24/216 |
| Frozen · constrained | 216/216 | 609/648 | 181/216 |

The constraint gained 157 exact records and lost none. All 216 constrained replies were valid JSON. **35 still contained a transcription error.** A separate copy tool can reconstruct the mapped fields. Its output receives no model credit.

For the trained checkpoints, the first two rows use the native engines. The last two replay the same adapters with the same constrained MLX decoder. The Pythia replay matched the native answers on all 24 unconstrained checks for each seed. The last column counts two attempts on every work.

| Training engine and decoding path | Seed 42 | Seed 91 | Both seeds |
| --- | ---: | ---: | ---: |
| Spyrm · native | 166/216 | 152/216 | 318/432 |
| Pythia 1.3.1 · native | 152/216 | 162/216 | 314/432 |
| Spyrm · shared decoder | 196/216 | 193/216 | 389/432 |
| Pythia 1.3.1 · shared decoder | 195/216 | 192/216 | 387/432 |

The native lead reversed across seeds. The paired difference in exact matches was +0.93 percentage points (95% interval −1.62 to +3.70). With shared decoding it was +0.46 points (−1.39 to +2.55). Both intervals include zero. The clearest gains came from the constrained replay. It recovered 71 records for Spyrm and 73 for Pythia across the two seeds, without losing an earlier exact match in this sample.
