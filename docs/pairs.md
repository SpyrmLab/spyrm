# Compare a lesson on two local checkpoints

In [Echo Studio](http://127.0.0.1:4937/compose.html), choose **Compare training** after installing at least one pair. Or open [the comparison](http://127.0.0.1:4937/compare.html) directly. Pick an agent and a lesson. Type one request, set a shared token budget and click **Generate both**. Each run reads the original request. The second model never receives the first model's answer.

The two short codes identify the weight files by their first ten SHA-256 characters. One job holds the model slot for both passes, so a scheduled experiment may wait. The lab checks the files again before the first pass and the MLX worker verifies the base and adapter for each answer. The browser receives partial results and shows the token count and elapsed time for each pass. This includes model loading. **Stop** or leave the page to cancel. When the model returns no text or reaches the token limit, the page marks that result.

When a word comparison is available, use **Underline changes** to switch between reading and checking edits. Extensive rewrites open in plain text. The page remembers your choice until reload. Neither view changes the answers or their export.

Open **Check both answers** to count words and test one or more rules against both responses. For example, enter a question mark in **Ends with** or a short phrase in **Include**. Each phrase field takes one string. The editor’s rules ignore case, normalize Unicode compatibility characters and collapse whitespace. Paragraphs need a blank line between them. Bullet counts recognize lines starting with a hyphen, an asterisk or • followed by a space. The browser supplies the word boundaries. Counts can vary with the browser version and language.

A worker checks the existing replies in this tab. It sends nothing to either model. A blank reply remains unscored. A pass on a partial response says nothing about the missing ending. Check the token limit notice, read each answer and verify the facts. Clear resets the rules. Starting another comparison also removes the rules. The download preserves the request and model responses without these temporary checks.

**Save prompt and answers** writes the request and both raw answers to a private JSON file. The form can hold a different question while the previous comparison is still visible. Open **Prompt used** to see exactly which text and settings produced the displayed pair. Closing the tab discards its comparisons. Downloaded files persist until you delete them. Avoid sharing prompts or model text without reviewing them.

## Set up the private model pairs

1. Set up the [language lab](field-lab.md) and train an adapter from an existing member checkpoint using the same Qwen2.5 0.5B base model and LoRA configuration. The [writing course](writing-course.md) gives one example. Use only models and metadata you trust.
2. Create a local JSON array under the ignored `runtime` directory. Each record names an agent, a lesson and two folders that contain `generative.json`, `adapter_config.json` and `adapters.safetensors`. Paths resolve relative to the current working directory. The following path names illustrate the structure. Supply your own folders.

```json
[
  {
    "member": "Echo",
    "lesson": "writing",
    "parent": "runtime/initial/Echo",
    "child": "runtime/writing-branches/Echo"
  }
]
```

3. From the source root run `node scripts/pair.mjs runtime/local-pairs.json`. The installer verifies the parent weight reference, the model identity and both adapter digests. Each distinct weight file is copied once. It ignores optimizer state, datasets and prompts. The operator names the member and lesson, so verify those labels against the training record yourself.
4. Restart the local lab when idle. It reads `runtime/pairs/index.json` at startup. To replace an existing collection, install into a new path with `SPYRM_PAIRS` and set the same environment variable when starting the server. An existing folder is never replaced. Keep the comparisons, inputs and weight files off the visitor site and out of Git.

## Which prompt goes to the model?

Each lesson has a fixed system instruction and uses the same chat template for both responses. The request is plain text of at most 3,000 UTF-16 code units. The full input with its template must fit 1,024 model tokens. Control markers `<|` and `|>` are disallowed.

| Lesson key | Purpose |
| --- | --- |
| `writing` | Complete a writing brief |
| `languages` | Answer in the requested language |
| `plain` | Follow a writing request after studying the original answers |
| `styled` | Try the same request after learning with explicit formatting requirements |
| `tables` | Return one short table value or count |
| `entailment` | Decide if the passage supports a claim using `yes`, `no` or `unknown` |

**Most likely token** uses greedy decoding. **Writing** uses the Studio prose sampler with seed 42 reset on each request. Tables and claims use greedy decoding. A fixed seed does not guarantee identical results across hardware or numerical libraries. Long or substantially different texts may appear without change marks.

Underlines identify wording changes. They cannot determine which reply is accurate. A personal experiment can repeat itself, skip constraints or invent information. It never changes a selected model, the training schedule or the [reported results](results.md).
