# Three experiments you can repeat

[Spyrm](../README.md) · [Installation](../docs/desktop.md) · [All guides](../docs/README.md)

The first two experiments use Node.js 22+ in a checkout of the current `main` branch. The third runs in Echo Library. All three work on CPU without downloading language models.

## Read the decision

```sh
npm run demo
```

A message router can send a request to an inbox or hold it for review. It never calls an external service. This [example](decision.mjs) trains fresh models in memory with seed 42. Nothing is written to your lab.

[![The trial starts with Echo and Pip, compares the three specialists, and ends with Kip checking both models.](../docs/media/trial.svg)](../pass/trial.mjs)

**Choose a candidate.** Pip divides 160 training messages into five folds. Mist, Zip and Drift each try nine recipes under two orderings and refit their best one. That makes 273 specialist fits. They use 60 separate validation messages to choose a candidate.

| Agent | Features | Validation correct | Selection score |
| --- | --- | ---: | ---: |
| Mist | Words | 45/60 | 0.475 |
| Zip | Word fragments | 48/60 | 0.475 |
| Drift | Both | 51/60 | 0.400 |

Why Zip? The [scoring function](../engine/training.mjs) penalizes wrong destinations and forwarding unrelated requests. Drift gets the most validation answers right but has a lower score. Zip and Mist tie on score, then Zip wins on accuracy. Echo locks the choice before Kip opens the test set.

**Test both models.** On the next 60 messages, exactly three decisions change.

| Message | Reference | Zip | Expected |
| --- | --- | --- | --- |
| Could you explain the file size limit? | Docs | Hold | Docs |
| Can you play some music? | Human support | Hold | Hold |
| Teach me how to install a dishwasher. | Docs | Hold | Hold |

The reference routes 35 of 40 valid requests correctly and holds 15 of 20 unrelated ones. Zip gets 34 and 17. Its total rises to 51 from 50, yet it fails the [acceptance rule](../pass/trial.mjs) because one fewer valid request reaches its destination. This result applies to this trial. A separate [24-message check](../docs/field-tests.md) has no vote.

```sh
node examples/decision.mjs --json
node --test tests/decision-example.test.mjs tests/pass-release.test.mjs
```

The JSON contains the scores, changed messages and individual checks. The tests verify the outcome and compare fresh predictions with the [recorded trial](../public/pass-sample.json). See [Lab Pass](../docs/lab-pass.md) for the optional service. It stays disabled during this experiment.

## Teach a correction

This experiment writes a small classifier to disk. Use a new output path for each run.

```sh
node cli.mjs train tools --out runs/lesson
node cli.mjs predict runs/lesson "Any uptime issues?"
node cli.mjs correct runs/lesson "What is the current uptime?" status
node cli.mjs predict runs/lesson "Any uptime issues?"
node cli.mjs predict runs/lesson "Any uptime issues?" --version 0
node cli.mjs export runs/lesson --out runs/lesson.html
```

The original model holds the request (`oos`). A correction on a **different phrase** changes the prediction to `status`. Selecting version 0 gives the original result again. On this run the held-out total stays at 50/60. One useful correction can leave overall accuracy unchanged.

Open `runs/lesson.html` with the network disconnected. Type a new question. The portable tool includes model vocabulary, so review the contents before sharing a model trained on private data. [CLI reference](../docs/cli.md)

## Check a source

1. Save [ferry.pdf](ferry.pdf), a fictional three-page field guide. In the desktop lab or after `npm start`, open **Library**.
2. Choose **Source search** and add the file. Ask *What time does the backup ferry depart on Sundays?*
3. Open **[1] ferry.pdf · Page 2**. The backup ferry leaves at 10:40. Page 1 has a different time for the south pier.

![The original question, passage and page reference in Echo Library](../docs/media/ferry.png)

Try an unanswerable question such as *How much is a ticket?* A search engine can find a related passage even when the fare is missing. Check what the passage actually says. For a second experiment with a local language model, [remove the supporting evidence](../docs/library.md#test-evidence) and ask again.
