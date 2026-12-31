# CPU routing models

Spyrm learns how to assign one label to each short message. The model suggests a route. It never calls a tool, sends a message or approves an action. A route of `oos` means the model held the message for human review. A label named `human` is a separate trained route for messages that request support.

## Echo + 5 in the lab

**Start training** starts one local experiment. The coordinator and its five specialists use six Node worker threads. Each worker reports actual computations. The application samples search progress to limit UI work. Fast operations may finish between frames and remain visible in Activity. No timers extend the experiment.

1. Pip checks class sizes and vocabulary, then builds stratified partitions of the training split. Each training row is held out once per repetition. The budget scales down for large jobs and allows up to five folds, ten repetitions and five shuffles per fold.
2. Mist trains word features, Zip uses subword features and Drift combines them. These three jobs run concurrently. Every fit starts with fresh weights. They compare mean top-1 accuracy, then worst ordering and loss on held-out folds. Each worker refits its winning recipe on all training rows and selects an epoch and threshold on validation.
3. Pip counts repeated errors across the three winning recipes. Kip independently recomputes each checkpoint's validation decisions. Echo picks the first winner, then requires a strictly higher validation score and zero losses among previously correct validation decisions. The three rounds cover defaults, a grid of learning rates and replay fractions, then a narrower search based on measured difficulty.
4. Echo locks the weights before Kip evaluates the test split. Benchmark compares against the centroid baseline. A later run with the same dataset, fingerprint, seed and epochs checks the last unedited team checkpoint on validation and uses fresh partitions. A run can keep the same model. Test scores never decide which model wins.

Network displays the actual linear classifier and softmax probabilities for one probe. Its top feature contributions and the remainder sum to the logits. The running view samples real intermediate fits. Private imports omit the original text and labels in the live stream. A prediction in the playground can be inspected separately. Use the current model's **Verify results** or run `node scripts/verify.mjs RUN_ID [HOME]` to recompute every test route, score and summary from the saved checkpoint. Repeating the same test is a consistency check. For new evidence, use a separate labeled batch.

## Single-worker training

Run the [CLI](cli.md) or import the CPU engine directly. All operations below run synchronously on the current machine with Node.js 22 or later. The web lab runs fitting on a worker thread.

```js
import { load, train, predict, correct, portable } from './engine/index.mjs'

const data = load('tools')
const options = { mode: 'Auto', epochs: 8, seed: 42 }
const { model, report } = train(data, options, pass => {
  console.log(pass.mode, pass.epoch, pass.accuracy, pass.rehearsed)
})
console.log(report.accuracy, report.baseline)
const message = 'What is the current uptime?'
console.log(predict(message, model).route)
const update = correct(model, message, 'status', data)
console.log(update.accepted, update.gained, update.lost)
const html = portable(update.model, 'tools')
```

## Data and splits

The two original datasets use fictional English messages. The **tools** dataset covers documentation, release history, service health and escalation to a person. The **inbox** dataset covers sign-in, billing, delivery and returns. Both contain unrelated questions, including deliberately difficult examples such as a delivery status request intended for another business.

The **travel** dataset comes from [CLINC150](https://github.com/clinc/oos-eval/blob/master/data/data_full.json) by Larson et al. (2019), [An Evaluation Dataset for Intent Classification and Out-of-Scope Prediction](https://aclanthology.org/D19-1131/). This distribution uses eight English travel intents from the source splits and the validation and test out-of-scope rows. See [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) and the [license text](../datasets/CLINC-LICENSE.txt). Retain this attribution with derived datasets and travel models. Original Spyrm code is MIT licensed. The linear learner builds on the [Local training lab](../engine/LICENSE).

| Dataset | Train | Validation | Test | Out-of-scope test |
| --- | ---: | ---: | ---: | ---: |
| tools | 160 | 60 | 60 | 20 |
| inbox | 120 | 48 | 48 | 16 |
| travel | 800 | 260 | 1,240 | 1,000 |

The function `parse(raw)` accepts UTF-8 CSV or TSV with a `label,text` or `text,label` header. Without a header the order is label then text. Quote fields containing a separator and double embedded quotes in CSV. A JSON array of objects with string fields `text` and `label` also works, as does one such object per line.

- Use 2–24 labels and at least five unique examples per label. Optional `oos` needs at least two examples. Label names begin with a letter or number and allow spaces, underscores and hyphens, up to 40 characters.
- Use up to 5,000 messages, 512 characters per message, 750,000 characters per import. Feature and parameter limits can reject unusually diverse inputs.
- Each class is shuffled with a fixed seed of 401. One fifth, rounded down, goes to each of test and validation. The rest goes to training. Only validation and test receive `oos` rows. The optimizer seed affects fitting independently.
- Unicode normalization, case folding to lowercase and tokenization reject duplicate messages across splits. Similar examples and repeated conversations can still leak information. For related conversations, split whole conversations upstream and pass `{train, val, test}` arrays of `[text, label]` pairs directly to `train`. Include each trained label in each split.
- Training, predictions and downloads can expose personal data. Scrub private identifiers before import and use data you have permission to process. Exported weights include vocabulary. Treat learned terms and label names as private.

### Approved tool decisions

To train from independent tool decisions, export one reviewed conversation per JSONL line or put the objects in a JSON array. This single example becomes `["Is the API down?", "status"]`. Training still needs at least five distinct requests for each of two or more tools.

```json
{"approved":true,"conversation_id":"case-1","messages":[{"role":"user","content":"Is the API down?"},{"role":"assistant","tool_calls":[{"type":"function","function":{"name":"status"}}]}]}
```

Set `approved` to the boolean `true` only after checking that the route was correct. Each conversation must have one plain-text user request followed by one assistant function call. A single trailing tool result is allowed if its `tool_call_id` matches the call's `id`. Spyrm discards system messages, assistant prose, arguments, IDs and results. It never executes a call. Strip sensitive details before uploading.

Use a unique nonempty string or integer for each optional `conversation_id`. Repeated IDs within a file, multiple calls, extra turns and records mixing `messages` with `text` or `label` are rejected. Add unrelated requests as separate ordinary rows such as `{"text":"Play a song","label":"oos"}`. The function name `oos` is reserved.

For an independent evaluation set, import `readRows(raw)` from `engine/data.mjs`. It checks the same file formats, limits and duplicates, then returns the original sequence of `[text, label]` pairs without splitting or requiring a minimum count per label.

## What happens during fitting

1. Build document frequencies and label indices on training rows alone. **Words** uses tokens, **Pieces** uses boundary-marked character trigrams, and **Mixed** combines those with adjacent word pairs and a double weight on words. For training sets over 180 rows, drop features seen in only one row unless doing so would empty the vocabulary. Each feature receives weight `1 + ln((N+1)/(df+1))`. Normalize each sparse vector by its Euclidean length. Unseen features contribute to length with zero document frequency so that rare unknown text reduces confidence.
2. Train a multiclass logistic classifier with softmax and stochastic gradient descent. Each pass shuffles the training examples and uses learning rate `1.3 / sqrt(epoch)`. Echo scores the training rows again and replays up to 15% at 45% of that learning rate. It chooses examples with the lowest score for the true class, below 0.70. The number changes with the model. This is a deterministic training policy.
3. For each epoch, choose a route threshold from one percentage point above chance through 100%, using only validation examples. Score each candidate by `(correct known - 2 × wrong known) / known - 2 × false accepts / unknown`. Omit the second term when no out-of-scope rows are available. Break ties by accuracy, then coverage, then lower loss. A higher validation accuracy alone can lose to fewer false accepts.
4. In Auto, compare all three strategies and keep the highest-scoring checkpoint. An explicit mode searches only that strategy. Each epoch emits one event after the actual update, covering its validation metrics, cross-entropy loss on known classes, rehearsal count and best checkpoint to date.
5. Evaluate the selected model on the separate test set. The baseline forms one unit-length centroid per class from the word features, scales cosine similarities by 10 before softmax and chooses its own review threshold by the same validation rule. The baseline has no gradient updates. The test set never adjusts the weights, threshold or checkpoint.

## Reading the results

| Metric | Meaning |
| --- | --- |
| Accuracy | Exact routes across all test rows, including correct holds on `oos` |
| Top accuracy | Correct highest-ranked labels on known messages before applying the threshold |
| Coverage | Fraction routed to any trained label |
| Accepted accuracy | Correct routes among messages that avoided review. Undefined if none were sent |
| Wrong | A known message sent to the wrong trained label |
| Unknown sent | An out-of-scope message sent to any trained label |
| Review | All holds, including the correct holds on unknown messages |
| Loss | Mean negative log probability of the true class among known messages |

Illustrative results for Auto, eight epochs, seed 42, before edits or optional mentor suggestions.

| Dataset | Exact routes | Baseline | Known routed correctly | Unknown sent | Total review |
| --- | ---: | ---: | ---: | ---: | ---: |
| tools | 50/60 | 40/60 | 35/40 | 5/20 | 20 |
| inbox | 42/48 | 27/48 | 27/32 | 1/16 | 20 |
| travel | 1173/1240 | 1149/1240 | 211/240 | 38/1000 | 987 |

The travel results illustrate why accuracy alone can mislead. A policy that held every message would score 1000/1240 while routing nothing. In the tools demo a quarter of unrelated messages were still accepted. Scores are model preferences, not calibrated probabilities of success. More testing and human supervision are needed before operational use. The bundled examples have been inspected during development. Use fresh private evaluation data when comparing real systems.

## Corrections and exports

Corrections update a copy of the selected weights on one message, at most 30 steps. An edit needs to clear the existing threshold and preserve every previously correct validation decision and each saved correction. The response lists regressions and improvements. The guard cannot protect unseen messages. The engine rejects direct corrections to reserved validation and test examples. After any accepted change, existing test metrics are labeled as replay. The model can remember up to 100 corrections using sparse vectors. Retrain with the added examples to learn new vocabulary.

`JSON.stringify(model)` preserves the fitted model, its validation summaries and correction vectors. Load trusted exports with `JSON.parse`, then call `predict(text, model)`. Use `assess(data, model)` to re-evaluate a checkpoint with its own original dataset. The single-file HTML export embeds only the required inference fields and JavaScript. It runs offline, accepts up to 500 lines per batch and exports predictions as JSON. It contains no training rows or correction history, but its vocabulary may still reveal words from the training data.
