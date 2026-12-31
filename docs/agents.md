# Autonomous lab

The [generative lab](generative.md) has a separate scheduler and six decisions on a shared model. Its toggle and checkpoints are independent of the routing workflow described below. Both workflows share a local compute slot.

## Local operation

Spyrm runs the agents in the local Node service. Use Node 22+ and a local llama.cpp installation providing `llama-completion` on PATH. The tested setup uses Qwen 3.5 4B GGUF at `runtime/qwen3.5.gguf`. Set `SPYRM_TEACHER` for a different file with the same chat template. The model, private logs and run data are excluded from source distributions.

Run `npm start`. When weights are available, the lab starts the first cycle automatically. The service continues after all tabs close. Use **Pause agents** to cancel current work and save the pause, **Resume agents** to start again, or **Manual lab** to run a separate experiment. Setting `SPYRM_AUTONOMY=0` disables the autonomous workers for that server process.

The macOS service uses the current user's login session. If installing from source, stop any standalone Spyrm process on port 4937 first and inspect the generated file before loading it. Use a clean destination and the default model location. The service must be able to read the repository, write its local state and find llama.cpp.

```sh
mkdir -p runtime "$HOME/Library/LaunchAgents"
file="$HOME/Library/LaunchAgents/org.spyrm.studio.plist"
node scripts/launch-agent.mjs > "$file"
plutil -lint "$file"
launchctl bootstrap "gui/$(id -u)" "$file"
```

Check the running job with `launchctl print "gui/$(id -u)/org.spyrm.studio"`. To unload, use `launchctl bootout "gui/$(id -u)/org.spyrm.studio"` and move its plist out of LaunchAgents. The lab requires an awake computer and a logged-in user. Sleep suspends local computation. Closing the browser has no effect on scheduling. Launchd restarts the service after a crash and at login. A partial cycle is marked interrupted. The next cycle starts from the last committed models. Never run two service instances against the same storage.

## What decisions do the agents make?

Six dedicated Node worker threads share one offline inference queue. Each actor requests its own constrained language-model decision using its role, numerical evidence and history. Only fixed action identifiers can trigger computation. A missing runtime or failed decision causes a visible error and a retry with bounded backoff. No fallback selects an action on the model's behalf. CPU inference uses two threads. Manual work takes priority at the next inference or evaluation boundary.

- Echo chooses among the least visited datasets and sets a balanced or safety-focused objective. The bundled Tool router, Support inbox and Travel desk are eligible. With [discovery](discovery.md) enabled, Echo selects an approved source task and objective when a scan is due. Existing tasks rotate by recency with a limit on starvation.
- Pip retrieves and validates selected public data, measures vocabulary and coverage, then selects a diagnostic subset of validation messages. Options include short inputs, unseen words, unrelated requests and the label with the most validation misses.
- Mist, Zip and Drift fit word, subword and hybrid baselines independently. Each uses its own measured performance to choose feature weighting, order averaging, extra practice on hard cases, or extra training examples for the class with the most validation misses. When an unedited autonomous parent exists, the matching specialist can also choose **Continue training**. Each order starts from a copy of the selected weights and uses smaller updates. The parent remains unchanged. Only training rows are repeated. A new **Blend class evidence** option estimates how strongly each feature favors each label using smoothed training counts. It tries eight blends with the anchor and searches for a threshold that keeps earlier correct decisions. Other strategies average up to five training orders per epoch and recalibrate their thresholds. The first visit uses seed 42. Future visits explore different orders and avoid consecutive identical strategies when three choices exist.
- Bounded jobs of up to 1,000 training rows, 400 validation rows and 80,000 weights each for the selected and trial models can score all the worker's available strategies before the language model chooses one. The worker sends aggregate validation results including losses and eligibility. It submits the selected weights directly. Larger jobs fit the chosen strategy after the language model decides. Previous rejections inform the next choice. A repeatedly harmful strategy can sit out when two alternatives remain.
- Kip chooses a primary stress test for the activity view. Every potentially promotable model also undergoes all four checks for transposed letters, split words, joined words and deletion of a final letter. Kip compares counts separately on each changed subset.
- Echo requires a strict validation utility improvement, no previously correct validation case lost and no drop on any of the four stress sets. The safety objective also rejects an increase in incorrect routes plus false accepts. The diagnostic subset breaks competition between eligible candidates before overall utility. These deterministic checks always override the model's preferences.

The reference is an unedited autonomous checkpoint or a fresh Auto reference. Only a newly admitted model or first missing reference is scored on the held-out test set and saved. Kept checkpoints show their existing test result. The model does not see test scores when choosing actions. Perturbations are diagnostic, never counted as new test evidence. Higher validation performance can still come with more mistakes on unseen messages. Keep a human in the loop and test on fresh examples.

## Reading the lab

A filled segment indicates a completed model decision, not elapsed time. During standby the rows summarize the last action and its validation or stress result. The small curves show measured validation accuracy at each averaged epoch. Open a name to inspect task times and action IDs. Network shows sampled calculations from the first training row. Benchmark shows the latest completed comparison while the next experiment runs. Use **Verify results** to recompute every test prediction from the saved checkpoint. Earlier test scores refer to the original revision. Later manual edits to a run are excluded from future automated decisions.

The service waits 45 seconds after a completed cycle and three minutes after six consecutive cycles without a gain. Idle periods are labeled explicitly. `.spyrm/agents.json` stores the last 144 events, 18 comparisons and six observations per agent per dataset. The agent service never deletes existing models or processes imported datasets. No background tool can execute a user command, send messages or make purchases.

Run `node scripts/agent-check.mjs` for an isolated six-cycle experiment with real local decisions. It skips network discovery and never loads the active workspace. See [measured changes and limitations](benchmark.md#separate-six-agent-comparison).
