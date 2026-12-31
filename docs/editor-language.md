# Language changes in the private editor

In Studio, choose **Edit a copy** on a completed draft. If two passages appear to use different languages, open **Language changes**. Choose an entry to select the corresponding passage. When more than six changes appear, choose a passage in the menu and press the button below it. You can use the keyboard to move through the list without changing the selection in your draft. A bilingual passage can be intentional. Review quotations and names yourself.

The private editing worker reads the copy already in the tab. It returns language codes and character offsets. No text goes to a language service. The check has no effect on training, scores, routing, saved drafts or the competition. The public site does not load this model.

## What the check sees

A blank line separates passages. The editor skips Markdown block quotes and fenced code. It compares successive passages that it can identify. A missing hint may mean that a passage was too short or uncertain. A change within a single paragraph may go undetected.

The detector recognizes English, Spanish, French, German, Portuguese, Japanese, Korean, Chinese and Indonesian. It uses script checks for Japanese, Korean and Chinese and a compact CPU classifier for Latin text. It abstains on close scores. Malay, Filipino, Italian and Dutch appear only as negative examples. Catalan can be read as Spanish. Do not rely on this to identify unsupported languages.

## Measurements

These tests compare the old Studio prompt heuristic with the editor's new passage detector on source language labels. They measure language identification only. The evaluation uses one excerpt of up to 400 characters per record. The samples are separate from the editor user's drafts.

| Source and split | Detector | Right | Wrong | Abstained | Other languages called supported |
|---|---|---:|---:|---:|---:|
| Aya validation | Original | 172 | 0 | 44 | 12 of 288 |
| Aya validation | Editor | 207 | 1 | 8 | 0 of 288 |
| Aya held out | Original | 247 | 1 | 76 | 18 of 432 |
| Aya held out | Editor | 300 | 2 | 22 | 3 of 432 |
| OpenAssistant 1 | Original | 7,145 | 19 | 1,022 | 100 of 1,497 |
| OpenAssistant 1 | Editor | 7,928 | 31 | 227 | 118 of 1,497 |

The release criteria on Aya were 12 additional correct, at most 3 wrong on the supported group and at most 4 incorrect acceptances on the outside group. OpenAssistant 1 was checked afterwards without tuning. A reviewed, non-deleted, non-synthetic reply was selected once per conversation tree, excluding identical normalized Aya excerpts. The comparison groups regional tags by language so `pt-BR` counts as Portuguese. Literal tags are included separately in the output for audit.

The second collection has 7,056 English and Spanish replies and only three in Indonesian. On the balanced Aya test Indonesian rose from 23 to 26 of 36. On OpenAssistant it fell from three to one of three. The editor also misidentified 105 of 238 Catalan replies as supported, up from 66. A source label can disagree with the language of an excerpt.

## Reproduce

Training uses [Aya](https://huggingface.co/datasets/CohereLabs/aya_dataset) by Cohere Labs and the Aya community. The extra test uses [OpenAssistant 1](https://huggingface.co/datasets/OpenAssistant/oasst1) from LAION and contributors. Both datasets are published under [Apache 2.0](../datasets/AYA-LICENSE.txt). The generated profile contains weights and trigrams. Neither corpus is in the source archive.

Run from the repository root with Node 22 or 24 and uv. Allow space for the two source downloads and temporary files. Keep the data directory private. The commands refuse to overwrite existing outputs.

```sh
set -eu
umask 077
d=$(mktemp -d)
python=python3
aya=$("$python" -B -c 'import sys;sys.path.insert(0,"scripts");from language_data import URL;print(URL)')
oasst=$("$python" -B -c 'import sys;sys.path.insert(0,"scripts");from dialogue_data import INPUTS;print(INPUTS["oasst.gz"][0])')
curl --fail --location "$aya" --output "$d/aya.parquet"
curl --fail --location "$oasst" --output "$d/oasst.gz"
uv run --no-project --python 3.12 --with pyarrow==22.0.0 python -B scripts/language_examples.py "$d/aya.parquet" "$d/examples.json"
uv run --no-project --python 3.12 --with pyarrow==22.0.0 python -B scripts/language_examples.py "$d/aya.parquet" "$d/outside.json" --outside "$d/oasst.gz"
node scripts/train-language.mjs "$d/examples.json" "$d/profile.mjs"
cmp "$d/profile.mjs" public/language-profile.mjs
node scripts/test-language.mjs "$d/examples.json" "$d/outside.json"
```

Preparation reserves the separate language course, the larger writing lessons and 24 additional prompts. It excludes normalized duplicates and selects a single excerpt per source record. The split contains 1,240 training rows, 504 validation rows and 756 test rows. After removing three short rows, Spyrm fits 1,237 examples over eight epochs. Validation chose 1,024 trigrams present in at least seven records with 8-bit weights, a minimum score margin of 3.25 and minimum trigram coverage of 20%. The resulting module is 17,061 bytes.
