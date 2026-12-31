# Loopback API

Start with `npm start`. The default origin is `http://127.0.0.1:4937`. Use the exact same origin in browser requests and send `Content-Type: application/json` with every POST. The server rejects bodies larger than 3,200,000 bytes. The API is unauthenticated. Read the [local security notes](../SECURITY.md).

## Autonomous lab

`GET /api/agents` returns the current snapshot. Subscribe to `GET /api/agents/events` with EventSource for coalesced snapshots including the six worker states, decision times, available actions, activity log, recent experiments and scores. Each connection begins with a complete snapshot. Use `phase`, `cycle`, `seq`, `agents` and `next` to distinguish active work from scheduled retries and pauses. Times use milliseconds since the Unix epoch.

Send `{"enabled":false}` or `{"enabled":true}` to `POST /api/agents` to pause or resume. Enabling requires a configured local model. The endpoint accepts no prompts or model paths. Reports from saved experiments are available through the normal run and prediction endpoints. See [agent operation](agents.md).

## Train and predict

Run the following with Node.js 22 or newer as an ES module while the server is running.

```js
const url = 'http://127.0.0.1:4937/api/'
async function call(route, data) {
  const res = await fetch(url + route, data ? {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(data)
  } : {})
  const value = await res.json()
  if (!res.ok) throw Error(value.error)
  return value
}
const {id} = await call('train', {dataset:'tools', mode:'Auto', seed:42, epochs:8})
let run
do {
  await new Promise(resolve => setTimeout(resolve, 250))
  run = await call('run?id=' + id)
} while (run.status === 'training')
if (run.status !== 'ready') throw Error(run.log[0].message)
console.log(run.report.correct, run.report.total)
console.log(await call('predict', {id, texts:['Is the API available right now?']}))
console.log(await call('challenge', {
  ids:[id], raw:'label,text\nstatus,Are your service endpoints timing out?\noos,Where is the museum?'
}))
```

## Read

| GET path under `/api/` | Response |
| --- | --- |
| `state` | Dataset catalog, run summaries, busy ID and model configuration flags |
| `events` | Server-sent JSON events for training passes and status changes. Read the run after reconnecting |
| `run?id=…` | A private run with step history, activity, edits, configuration, dataset fingerprint and test details |
| `data?id=…` | Private train, val and test arrays of text and label pairs |
| `export?id=…&type=…` | Download `report` for any ready run, `app` or `weights` for CPU, `adapter` for LoRA |
| `source` | Allowlisted source ZIP. Requires the system zip utility |

## Follow the worker

Subscribe to `/api/events` with EventSource. The initial event for a job has `kind: "start"`. For single-worker training, each completed epoch yields a `progress` event. LoRA also sends `phase` updates, including batch numbers, and Qwen can emit a `mentor` event. The final `end` event reports `ready`, `stopped` or `failed`. Only count `progress` events as new epochs. Other events can repeat the latest step. To recover from a dropped connection, read `state` and then request the active run by ID.

Pass `team: true` with `mode: "Auto"` and no mentor for [Echo + 5](training.md). This always disables observation delays. Events with `kind: "team"` carry `work` with a per-run sequence number, worker thread ID, actor, task, zero-based round and state. Search events carry measured counts and may include a top-level network sample. Completed fit events carry validation curves. The run stores `team.events`, latest `team.samples`, optional parent ID and, after evaluation, `team.study` with the search results. Recover a missing sequence by fetching the full run.

CPU progress includes `step.rehearsal` when examples were replayed. Its zero-based `row` refers to the training split. The `before` and `after` fields are uncalibrated scores for the correct label of the lowest-scoring example before and after the full replay pass. The event omits the message and label. Older runs can lack this field. Set `observe` to true to pause the CPU worker between passes. The pauses are included in elapsed time and excluded from compute time.

## Write and compute

| POST path | JSON body and behavior |
| --- | --- |
| `import` | `name` and `raw` in a supported [text format](training.md). Returns dataset metadata |
| `train` | `dataset` ID and optional `mode` (Auto, Words, Pieces, Mixed, LoRA), `seed`, `epochs`, `name`, `observe`, `team` and `mentor`. Returns 202 with the new `id` |
| `stop` | `id` of the current job |
| `predict` | Ready run `id` and `texts` array with 1–100 messages. With `inspect: true` and one CPU input, also returns a network trace. Returns predictions with scores and total elapsed milliseconds |
| `verify` | Ready CPU run `id`. Recomputes the current revision from disk and checks every test prediction, counts and fingerprint. Returns `ok`, revision, fingerprint and counts on success |
| `challenge` | `ids` of one or two models with the same labels and `raw` labeled data for 1–100 cases. Returns per-run metrics and predictions in input order. Does not persist the new batch |
| `teach` | CPU model `id`, current integer `revision`, new `text` and target `label`. Inspect `accepted` and `regressions` before refreshing |
| `undo` | CPU model `id` and current `revision`. Discards the latest manual edit |
| `ask` | Optional run `id` and `messages` with user or assistant role and content. Requires a local language model |
| `plan` | Ready run `id` and `goal` up to 700 characters. Qwen proposes a configuration. Review it before sending a separate training request |
| `delete` | Permanently remove the run and revisions identified by `id` |
| `forget` | Permanently remove the imported dataset identified by `id` once all dependent runs are removed |

Only one training job, language-model request or adapter prediction can use the local worker at a time. A failed or interrupted run retains an activity record. Data checks reject exact normalized duplicates in a challenge against the selected training, validation, test, mentor and saved manual examples. They cannot detect paraphrases, previous challenge batches or undocumented use of the data elsewhere. Keep a separate final evaluation set.

An `oos` route means human review. Measure coverage and false accepts before using any router. Timing for LoRA predictions includes model loading. Treat error messages, responses, downloaded results and weights as private.

## Observatory and Playground

- GET /api/observatory returns recent cycles with event traces, daily reports and source provenance. It is private. GET /api/reports?date=YYYY-MM-DD downloads a UTC summary.
- GET /api/playground returns a projected catalog of autonomous models. GET /api/playground/model?id=ID returns one classifier. Append &download=weights or &download=app for an attachment. IDs belong to the gallery, never to a training run. The UI runs prediction locally.
- GET /playground.html opens the comparison interface. Export an independent static copy as described in [operations](operations.md). Keep the control API private.

## Library

- `GET /api/library` reports `local`, `models`, `devices`, `rooms` and `directory`. On the private service it includes the preferred device and busy state. Visitors receive no lab model IDs. Browser GGUF choices come from the fixed [catalog](../public/library/catalog.mjs).
- `POST /api/library/chat` is private. Send a model ID from that service, an advertised device, a list of up to ten messages ending in a user turn, and `limit` of 128, 256, 512 or 768. Each message has a `role` and nonempty `content`. The serialized prompt has a 4,096-character bound. Expect newline-delimited JSON events, ending with `done`, `text` and runtime information or an error. Disconnect to cancel. The server runs one native job at a time. Private MLX and PyTorch Library inference accepts up to 2,048 input tokens, or 1,024 in low-memory mode. A retained worker returns `lease` and `idleMs` with the final event.
- `POST /api/library/release` takes `{lease}` from a completed answer. It returns `{released}`. A stale or unknown lease returns false. A release cannot interrupt an active job. The process also exits after 45 seconds of inactivity. The visitor API exposes neither chat nor release.
- `GET /api/desktop/weights` is specific to authenticated desktop sessions. It returns catalog IDs, partial byte counts and an optional remembered choice. The corresponding POST takes only `action` and `id`. Download, remove and preference operations accept no URL, file path or arbitrary message.
- The optional [visitor relay](public-site.md#optional-guest-sessions) is separate. A shared model does not grant access to these private operations.

## Private generative lab

The [generative lab](generative.md) runs one local job at a time with [MLX or PyTorch](accelerators.md). Its endpoints are absent from the visitor site. Pairs have string fields `prompt` and `completion`, up to 4,096 UTF-16 code units each, within the 3,200,000-byte request limit. Each training sequence fits in 1,024 tokens including EOS. Supply unique prompts across all splits.

- `GET /api/generative` reports availability, occupancy, run IDs, status and per-epoch losses. The `auto` field includes scheduling, agent events, selected IDs by task, comparison counts and example prompts.
- `POST /api/generative/auto` accepts `{enabled:true}` or `{enabled:false}`. The choice persists locally. Turning it off cancels only the current automatic cycle. The service controls task choices, paths and hyperparameters.
- `POST /api/generative/train` accepts `{train,validation,epochs}` with 8–128 training pairs, 2–32 validation pairs and 1–8 epochs. Optional `device` selects an available backend. Set `personalTask` to `instruct` for the pinned Qwen2.5 Instruct model and omit it for SmolLM2. A 202 response supplies the run ID.
- For [structured answers](generative.md#structured-answers), set `preset` to `structured` (SmolLM2) or `structured-qwen` (Qwen 0.5B). Omit `personalTask`. These presets require an available MLX device, use raw prompts and disable export. Check `structuredDevices` and `structuredQwen` in the status response.
- When a ready run reports `labelCount`, prediction and evaluation accept `closedLabels: true` for this server session. The default is false. This forces one of the repeated training answers even on unrelated input. Evaluation constrains both models.
- `POST /api/generative/stop` accepts `{id}`. Cancelling an active job requests termination.
- `POST /api/generative/predict` accepts `{id,prompt,maxTokens}` with a 1–1,024 token budget and returns generated text.
- `POST /api/generative/evaluate` accepts `{id,examples,maxTokens}` with 1–24 test pairs. It compares greedy predictions from the base and selected adapter. The optional limit defaults to 128 tokens, up to 1,024 per answer and 3,072 per batch. It returns the exact counts and both prediction arrays.
- `GET /api/generative/export?id=ID` returns only adapter weights, adapter configuration and generation metadata. Training can memorize text. Keep sensitive adapters private.
- `POST /api/generative/auto/next` with `{}` asks for the next due task early (202). Automatic training must be enabled and both training services idle. This schedules one experiment. Follow `GET /api/generative` for the actual result.

## Echo Studio

`GET /api/compose` reports Instructor availability, model availability, busy state and available checkpoints per task. An agent entry carries the cycle, focus and selection flag. When it has no selection it can refer to the latest trial. The mode `echo` names the 4B instructor. Use `agent:Echo` for Echo's own small adapter. Other names are `Pip`, `Mist`, `Zip`, `Drift` and `Kip` with the same prefix.

The Studio's optional wait checks availability from the current tab. A pending request sends only status reads until a slot is available. The final POST can include `waitFor` with the selected cycle number, personal checkpoint creation time, or the string `echo` or `base`. The server rechecks availability before acquiring the worker. A conflict returns HTTP 409 with `reason` set to `busy` or `model`. The server stores no queue.

`POST /api/compose` streams newline-delimited JSON. For example, on a host with the instructor installed, run the following from the same machine.

```sh
curl -N -H 'Content-Type: application/json' -d '{
  "task":"writing", "mode":"echo", "limit":512, "outputLanguage":"en",
  "prompt":"Write a letter to my neighbor returning a lost kite. End with Thank you.",
  "rules":{"end":"Thank you.","min":60,"max":120}
}' http://127.0.0.1:4937/api/compose
```

- Use a task from `writing`, `dialogue`, `brief`, `math`, `lists` and `reading`. Other modes include `base`, `selected`, `trial` and `personal` for the frozen, selected, latest and manually trained models. Check availability first.
- A prompt can contain up to 3,000 UTF-16 code units. Reading takes a question of up to 500 units and a separate `passage` up to 2,200. Reading requests a literal quote and takes no output transformations. A response with `sourceBound: true` uses a constrained decoder. It may decline with ∅. A literal match has `stats.quote` with zero-based UTF-16 offsets into the original passage. Use `passage.slice(start, end)` to verify the text. A copied string alone gives no correctness guarantee. The output limit is 32–1,024 tokens, default 384. Model context, UTF-8 size and the check list can reduce available space.
- In `echo` reading mode, wait for `done`. The instructor buffers its excerpt. You may receive a `{"kind":"checking"}` event while the same model checks the evidence. `first.support` may be `kept` (first check supports), `mixed` (second check disagrees), `withheld` (both checks reject) or `unchecked` (too long to verify). On rejection `first.text` is ∅ and `first.proposal` contains the discarded span offsets. A direct refusal, a clipped answer or the small-model decoder skips this stage. A refusal has no literal match. Treat it separately from an incorrect quote in the interface.
- Optional `style` for writing accepts `auto`, `letter`, `fiction` or `notes`. Default `outputLanguage` is `prompt`. Use `auto` to infer the language of writing and dialogue requests, or a supported language code to specify one. Valid combinations of counts, phrases, formatting, JSON and numeric checks are defined in [validateRules](../engine/draft.mjs).
- A `partial` event carries the draft so far. Replace the previous text. A `done` event includes the first response, optional edit, acceptance flag, mode, cycle and elapsed time. If `repair` is true, the instructor can make a second attempt. The server can report an HTTP error before streaming or a terminal `error` record during a stream. Closing the request cancels work. A disconnected or incomplete stream is never a completed answer.
- For [guided composition](guided.md), set `guided: true` with `mode: "echo"` on a new draft and leave `repair` off. For `writing`, partial events include `section` and `total`. The limit applies to each paragraph up to 384 tokens. The final `first.guidance` is `sections`, with an aggregate token count when available and the number of generated paragraphs in `first.sections`. For `math`, omit output checks. The model selects an arithmetic expression in at most 96 tokens. A successful calculation yields `first.guidance` of `formula`. On `noFormula`, `first.text` is ∅. A valid expression may use the wrong operations.
- To continue, send the same request, the previous answer as `prefix` and its returned cycle as `expectedCycle`, with both guided mode and repair disabled. The draft is limited to 32,000 UTF-16 code units. Source-bound answers require a fresh request with a larger budget. Keep your own copy.
- `POST /api/compose/checks` accepts `{"prompt":"…"}` and returns `items` containing an excerpt, type and proposed check changes. Verify each suggestion before reusing it in `rules`. `POST /api/compose/review` accepts the original task, prompt, rules and a draft as `text`. It streams a separate instructor revision. Check `first.excerpt` to see whether the reviewer read excerpts.
- On a repeating prose draft, the review route also accepts `restart: true`. Send the previous draft as `text` for the eligibility check. The new generation starts from the request and its checks without using the old draft as an example. Only non-JSON writing, dialogue and complex instructions qualify. A valid restart sets `first.restart`. Preserve the first draft yourself. A repeated refrain can be intentional.
- For an independent answer to a math or reading question, submit a new `POST /api/compose` request with `mode: "echo"`, the original prompt, passage, rules, style, language and limit, and `repair: false`. Omit the previous draft, prefix and expected cycle. Studio performs the optional [side-by-side check](../public/independent.mjs) in the browser.

### Inspect arithmetic

For `task: "math"`, each `equation` in `stats.checks` includes a one-based row, zero-based UTF-16 `start` and exclusive `end` offsets plus an optional `mismatch` showing the two unequal values. Use these positions on the original response text. The parser accepts complete expressions with numbers, parentheses, basic arithmetic and a single currency. It never runs the draft as code. A calculation can appear within a sentence.

An exact equality says nothing about which numbers or operations the problem calls for. A mismatch can be intentional. The parser assumes a decimal point and comma grouping. `stats.estimates` records inexact equalities consistent with rounding to the displayed decimal places. These receive no exact pass or penalty. `stats.unchecked` counts lines with an equals sign that could not be checked, including those after the 32-expression cap. Missing equations and ordinary text do not count toward that number.

### Formatting in a brief

For a template, try this `rules` object in a `brief` request.

```json
{
  "term": "rain", "uses": 2, "termMode": "min",
  "heading": "markdown", "blanks": 2, "highlights": 2,
  "postscript": "P.S."
}
```

- Use `term` and `uses` together. Counts are integers from 1 to 32. Leave out `termMode` for an exact count or choose `min` or `max`. Use the `avoid` array to prohibit a phrase.
- The heading can use `markdown` or `angle` for a title like `<<Winter>>`. Leave out `paragraphs` when requesting a heading. A postscript begins a new line with `P.S.` or `P.P.S.` and a message.
- `blanks` and `highlights` are minimum counts from 1 to 32. Fields contain a letter inside square brackets. Emphasis uses matching single or double asterisks on one line. The check counts occurrences, including repeated labels.
- `quoted: true` requires straight double quotes around the response. A fixed start or ending must then include its quote. Choose either prose formatting checks or JSON.
- Each proposed rule carries its source text in `quote`. The browser asks permission before applying suggestions. It can also draw attention to potential commitments in practical drafts. This separate local aid leaves the response and scores unchanged.

### Optional source check

`GET /api/compose` advertises `readerCheck` when the private reading lab and its separate adapter are installed. With the lab idle, send a same-origin `POST /api/compose/evidence` containing only the two strings `question` and `passage`. The reading limits above apply. A successful call returns one JSON object, `{"flagged":true}` or `{"flagged":false}`. A flag suggests missing evidence. A clear result offers no guarantee of correctness. The checker has no access to the draft, the instructor or the reference answers.

This call uses the single local generation slot. It stops on cancellation or after two minutes, and discards the private input file. Do not send it through the public relay. See [train and test the source checker](instructor.md#train-the-optional-source-checker).

## Language feed

`GET /api/research` returns a filtered snapshot of completed and current automatic language work. The visitor server revalidates the saved snapshot and computes `stale`. There, `GET /api/research?view=pulse` requests a small active-task indicator for the landing page. An idle, missing or stale feed has no live indicator. No endpoint on the visitor server accepts a draft or starts training. See [the publisher setup](public-site.md).
