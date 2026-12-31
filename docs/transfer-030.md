# English transfer set

The [fixture](../datasets/transfer-030.json) contains 72 English prompts for evaluating an already trained model. Each of the three tasks has 24 rows. Keep the file out of training, validation, prompt selection and checkpoint selection. Each row uses the [original benchmark format](../scripts/benchmark.py), including a leading space on the completion.

## Origins and selection

- **Tickets.** Spyrm created six synthetic support requests per desk. Each of six fictional first names appears once per desk. Both the wording and the names are new relative to the original ticket split. The exact answer requires the right desk and a correctly copied name. No customer data was used.
- **Travel.** The source is the [bundled subset](../datasets/travel.json) of [CLINC150](https://github.com/clinc/oos-eval/blob/master/data/data_full.json), [Larson et al., 2019](https://aclanthology.org/D19-1131/), licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) ([license text](../datasets/CLINC-LICENSE.txt)). Keep this attribution with derived copies. The requests and labels are verbatim. Spyrm sampled the source test split and added the benchmark prompt and answer formatting. Each of eight in-scope intents has three requests. There are no unknown intents.
- **Announcements.** The original 84 rows cover every pair of 12 cities and seven departure hours. Spyrm created 12 new rows with familiar cities and new hours, plus 12 with new cities and familiar hours. Each row has exactly one new field value. The sentence template stays fixed.

For travel, rank test requests within each intent by ascending SHA-256 of the UTF-8 string formed by `spyrm-transfer-030-v1`, a single LF and the source request. Visit intents alphabetically. Take the first three eligible requests per intent, excluding duplicates of any source training or validation request, any original benchmark request or any earlier selection. Compare lowercased text after removing characters outside ASCII letters and digits. Each task was shuffled separately with Python's `random.Random(3001)`. The tickets and announcements are original synthetic Spyrm examples under the [MIT license](../LICENSE).

## Verification and limits

Run `python3 -B tests/test_fresh_030.py -v` to check the fixture, reproduce travel selection and verify separation from all 84 original rows per task. The SHA-256 of the UTF-8 file with LF endings is `d8ba0b5f358052892dfc969c245da90986e04ee42e79f0ca3e2e0ffc45565d87`.

Public CLINC150 requests may have appeared in pretraining. Distinct wording can express nearly identical requests. The two synthetic tasks test narrow formats. This small sample cannot establish performance on real support traffic, open-ended generation, other languages or unfamiliar intents. Reusing it across seeds keeps the number of distinct prompts at 72. Once results inform model changes, use a fresh holdout for further claims about unseen examples.
