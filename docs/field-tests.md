# Field tests

In [Playground](http://127.0.0.1:4940/playground.html?dataset=tools) select a supported task, then **Run 24 checks**. The same prompts go to A and B. The two columns always follow the current model selectors. Inspect each decision or save a JSON report. Changing a checkpoint clears the old comparison.

To check [Places in Indonesian and English](places-check.md), choose **Places & directions** and run either 80-case set. Start with the 50 in-scope requests, including ten requests for directions. The 15 unclear and 15 unrelated messages are scored separately. Each run uses the current model selection. Save the report before switching sets.

## Reproduce an observation

Download the JSON weights under A and B. In the extracted Spyrm source, pass the two files in display order. One model alone also works.

```sh
node scripts/field-test.mjs tools model-a.json model-b.json > comparison.json
```

Use `tools` for Tool router, `inbox` for Support inbox, `travel` for Travel desk, `places` for Places & directions or `card` for Card support. The report includes the pack ID, predictions, labels, thresholds and SHA-256 over compact JSON for the public weights and test cases. Digests require a secure browser context or Node. A gallery ID identifies the producer's original checkpoint and can differ from the exported digest when private metadata has been removed. Keep the files together because the gallery rotates.

## Reading the numbers

Edition `field-01` has 120 original, authored English prompts in five tasks. Each task contains 16 requests with one intended destination and eight requests outside the supported topics. A correct decision either routes to the expected destination or holds an unrelated message. Check **Correct category within scope** separately and aim to minimize unrelated requests accepted. The detailed report distinguishes routing to a wrong destination from asking a human to review a valid request. A classifier that always holds messages gets eight correct decisions and zero correct routes.

These are small diagnostic sets. They are separate from the training, checkpoint selection, validation and internal test pipeline. No user input is saved in this comparison. A public example set can become familiar over time. Do not tune thresholds on it or treat it as an estimate of performance in production.

## Contributing the next set

Keep prior editions available with their source versions. Agree on the labels and costs first. Write a new batch before inspecting model outputs, include unrelated messages with similar wording, remove duplicates across all splits and ask an independent reviewer to check ambiguous labels. Record any exclusions and freeze the file before running comparisons. Report regressions and rejected candidates alongside gains. A new pack is a new evaluation, never a training improvement on its own.
