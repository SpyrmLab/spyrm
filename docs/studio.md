# Spyrm Studio

[Open Arena](https://spyrmlab.github.io/spyrm/studio.html) · [Chat with the team](https://spyrmlab.github.io/spyrm/studio.html#chat) · [Market](market.md) · [Compute](compute.md)

Studio is available on Pages and in the latest source tree. Run `npm start` and open [Studio on your machine](http://127.0.0.1:4937/studio.html) to connect to your own lab.

## Train, inspect and correct

The starter contest runs automatically in your browser. Each of six small text classifiers trains for 12 epochs. The page uses up to three workers at once, with a fresh worker per fit. Expand **Inspect an epoch** to see validation utility, loss and the number of examples replayed during that epoch. **Scoring & activity** lists the actual worker events, even if a fast machine finishes between two screen refreshes.

The lesson uses the 120 training messages in the [support inbox](../datasets/inbox.json). For the browser experiment it splits those into 72 training, 24 validation and 24 test messages. The [market classifier](market.md) trains with all 120 and uses the original validation and test splits. Its scores answer a different question.

| Agent | Features | Starting rate | Hard-case replay |
| --- | --- | ---: | ---: |
| Echo | Words and fragments | 1.30 | 15% |
| Pip | Words | 0.85 | 40% |
| Mist | Words | 1.30 | 0% |
| Zip | Fragments | 1.30 | 0% |
| Drift | Words and fragments | 0.80 | 35% |
| Kip | Fragments | 0.90 | 30% |

Each lane has its own weights. Rates decay by the square root of the epoch. The [selection logic](../engine/arena.mjs) first picks each lane’s best checkpoint. Utility equals (correct known routes − 2 × wrong known routes) / known examples, minus twice the fraction of unrelated messages wrongly accepted. Ties favor accuracy, coverage, lower loss, then lane order. All lanes finish validation before the first test worker starts. The test column counts correct routes and correct referrals of unrelated messages. A high top score can still be wrong.

Try the selected Zip checkpoint on **My package broke**. Suppose the customer wants a replacement. Open **Teach a correction**, use the example and press **Learn this**. The route changes from delivery to returns. **Undo** restores the previous weights. Only the most recent accepted change per lane is undoable. A new edit must preserve previous correct validation routes and earlier edits. A held-out message is rejected. Scores marked with an asterisk reflect an edited model. The original contest winner stays fixed. Evaluate on fresh messages before using the result.

## Bring a lesson

Choose **Use my examples**, clear the sample, then paste one label and message per line or import a UTF-8 file. The first comma or tab separates the fields. Commas inside the message are preserved. Omit headers, quoting and multiline records.

```text
billing, Can you send me an invoice?
billing, I paid twice
billing, My card was declined
billing, How much do I owe?
billing, Email a copy of my receipt
delivery, Where is the parcel?
delivery, The box never arrived
delivery, Can I change my shipping address?
delivery, My order is still in transit
delivery, Who signed for this package?
```

Use 5–30 distinct messages for each of 2–6 labels. Optional `oos` rows (2–30) are unrelated requests that should go to review. These only enter validation and test. Stop cancels a contest and restores the last completed result.

**Save model** writes a portable classifier. Its vocabulary can reveal words from your examples. **Save run report** exports the recipe, validation curve and aggregate test counts for each lane. Keep your examples separately if you want to reproduce the split. **Market draft** transfers the selected classifier to the [listing editor](market.md) in the same tab. Review its vocabulary before sharing. The original tab’s results and corrections are in memory. Save anything you need before leaving the page.

## Ask a question

Echo Pro runs a user-selected language model on this device. Select **Download** to fetch a pinned model from Hugging Face, or provide a trusted GGUF with a chat template. The smallest catalog download is about 105 MB. Cached files are verified before use. Auto tries WebGPU and falls back to CPU. Stop terminates the current worker. The next generation reloads the weights.

Each agent has a separate conversation and a role prompt that includes its measured classifier results. The six conversations share one language model. Training a classifier changes its routing decisions and the summary used for chat. Language model adaptation is a separate [Compute job](compute.md). The chat model has no tools. Check any numbers it quotes against Arena. The page keeps up to 20 exchanges per agent in memory and passes up to four recent exchanges within a character budget. Reloading clears all six chats.

## Research feed and static hosting

The [research lab](agents.md) runs longer adaptive cycles, including [dataset discovery](discovery.md) when configured. On a lab or [read-only visitor host](public-site.md), Studio subscribes to the same-origin event stream to show real tasks for each agent. Opening the full feed shows the decision trail. Keep the private lab on loopback. Expose only the separate read-only projection on a properly configured HTTPS host.

For static hosting, run `node scripts/studio-site.mjs out/studio` with a fresh output directory. Serve the directory over HTTPS or localhost. The original offline trainer remains at the root. The static build intentionally has no research server connection, private file submission endpoint, server credentials or bundled GGUF weights. The starter contest runs on each visitor’s own CPU. Closing the tab stops it.
