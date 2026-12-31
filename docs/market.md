# Model market

[Open the market](https://spyrmlab.github.io/spyrm/market.html) · [Studio](https://spyrmlab.github.io/spyrm/studio.html) · [Source listings](../market/curated.mjs)

Search by creator, license or label. Select **Support inbox** and try `What is my tracking number?` to get `delivery`. Replace it with `Why have you charged my account twice?` to see the route switch to `billing`. Each keystroke runs the classifier in your tab. A message with no familiar features or a score below the model’s threshold goes to **Review**.

## Pick a file

| Action | Result |
| --- | --- |
| Download model | A portable `spyrm-router-v1` JSON classifier with the eight inference fields. Keep its source and license separately. |
| Save with credits | A `spyrm-listing-v1` JSON file containing the classifier, creator, license, source credit and examples. |
| Try a local file | Preview either format without uploading it. Test your own text and close the preview to return to the catalog. |
| Copy link | A link to a published model identified by the SHA-256 of the portable classifier JSON. It contains no test message. |

The checksum identifies model data. Confirm creator identity, rights and the trustworthiness of the catalog separately. The built-in scores count correct routes on each model’s own held-out split, including correct referrals of unrelated messages. The sets differ in size, labels and difficulty. A high score on a small split can change sharply with a few new messages.

| Included model | Test result | Source |
| --- | ---: | --- |
| Support inbox | 42 / 48 | [Orders and accounts](../datasets/inbox.json) |
| Inbox · Word model | 39 / 48 | [Same orders and accounts, word features](../datasets/inbox.json) |
| Community desk | 50 / 60 | [Tool requests](../datasets/tools.json) |
| Travel desk | 1,173 / 1,240 | [Eight-intent CLINC150 subset](../datasets/travel.json) · Larson et al. (2019) · [CC BY 3.0](../datasets/CLINC-LICENSE.txt) |
| Ruang kelas | 5 / 8 | [Indonesian classroom questions](../market/curated.mjs) |
| Places · ID EN ES FR | 93 / 128 | [Four authored language sets](places-model.md), including 48 requests for review |

Run `node --test tests/market.test.mjs` to recount the published results with the saved weights. The [catalog builder](../market/curated.mjs) trains on the CPU. Places has a [separate multilingual training recipe](../scripts/places-train.mjs). The visible examples illustrate the results and can overlap the test split.

## Compare decisions on the same messages

Filter by license and choose **Support inbox**. Compare it with **Inbox · Word model**. Enter up to 50 lines, one message per line. To score a row, put the expected label and one tab before the message. Use `oos` for messages needing review.

```text
delivery	What is my tracking number?
oos	What is the weather today?
```

Look at wrong routes, missed requests and unnecessary reviews individually. Only scored rows count toward correct decisions. Models with different labels can be compared on unlabeled text. A disagreement alone says nothing about which model is right. The summary download contains counts and model IDs. It omits the typed messages and their labels.

## Share a model

1. Train in Studio and send the selected classifier to the market, or choose **Share model** and open a JSON export. Studio hands off through same-tab session storage. The market removes the temporary entry when it opens.
2. Enter a creator name, description, applicable license, training source and one to five public examples. Check how the model routes each example.
3. Inspect the vocabulary. The export omits correction memory and run logs, but learned words, word pairs and fragments can expose private text. Handle the weights as sensitive until you have reviewed them.
4. Confirm permission and choose **Save listing JSON**. Send the file directly to a recipient or privately to a catalog operator. They can use **Try a local file** before accepting it.

The static Pages site never receives a submission. Its catalog changes when a maintainer publishes an updated build. Keep any applicable notices with shared files, including the [MIT text](../LICENSE) for Spyrm material and [dataset credits](../THIRD_PARTY.md). A public pull request exposes every word in the submitted file.

## Run a private review inbox

From a source checkout with Node.js 22 or newer, start a standalone inbox. These commands use a POSIX shell and a new directory outside the checkout.

```sh
market_dir="$(mktemp -d)"
printf '%s\n' "$market_dir"
node market/cli.mjs seed "$market_dir/catalog.json"
node market/server.mjs "$market_dir"
```

Open the printed loopback address. For a new classifier, **Share model → Send for review** asks for confirmation before transferring the listing to the local inbox. Existing classifier IDs are rejected. The server exposes only market assets, the approved catalog and a same-origin submission endpoint. It has no connection to lab data. Keep it on a trusted machine with a private working directory. Loopback does not authenticate local processes.

In a second terminal set `market_dir` to the path printed above and `receipt` to the 64-character value shown after submission. For a listing received directly, point `listing` at that file instead. Inspect the entire record locally, including the vocabulary, and independently confirm the credit, license and examples. Inspection output can contain private text.

```sh
listing="$market_dir/inbox/$receipt.json"
node market/cli.mjs inspect "$listing"
```

Set `review` to the exact `reviewSHA256` printed by **inspect** once you have checked the contents. The review hash covers the listing metadata and the classifier. Changing the creator or a single weight invalidates approval.

```sh
node market/cli.mjs approve "$listing" "$review" "$market_dir/catalog.json"
node market/cli.mjs check "$market_dir/catalog.json"
```

Refresh the inbox page to see the approved entry. End the server with Ctrl+C. The directory and pending submissions remain on disk for the operator to manage.

## Publish an approved catalog

Use the same `approve` command with `public/market.json` as the last argument to add a reviewed entry to a source checkout. Check the diff and rebuild your site. The CLI never deploys a change. A submission cannot supply its own benchmark. Each listing is limited to 1.5 MB. The catalog holds up to 64 distinct classifiers and 12 MB of compact JSON.

```sh
node market/cli.mjs check public/market.json
node --test tests/market.test.mjs
```

To withdraw an entry, use `node market/cli.mjs remove MODEL_SHA256 CATALOG` with its model ID from **check**, then redeploy. Removing an entry cannot recall copies already downloaded. Keep pending files and private inbox paths out of your repository.
