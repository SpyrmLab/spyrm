# Places in four languages

**Model ID EN ES FR** suggests a category in Indonesian, English, Spanish or French. A person should check the suggestion. The model cannot look up a venue, navigate, check current weather or make a booking.

**Bahasa Indonesia.** Pilih **Tempat dan rute**, lalu coba “Di mana restoran terdekat?” dan “Bagaimana cara ke stasiun dari sini?”. Model ini menyarankan **Cari tempat** dan **Petunjuk jalan**. Periksa hasilnya sebelum memakai label. Jika hasilnya **Perlu ditinjau**, baca pesannya dan tanyakan detail yang kurang. Keempat bahasa memakai satu model yang sama.

In the [market](https://spyrmlab.github.io/spyrm/market.html#5b6ab3c49a9cde3c677c8d0453a64b1d19cf02be5417c90daedc32485e59c10a), choose **Places · ID EN ES FR**. The [portable JSON](../public/places.json) works with `predict(text, model)` in [engine/features.mjs](../engine/features.mjs).

In a local or visitor Playground, choose **Places & directions**. A starts with the multilingual model. B shows the selected English gallery model if one is available. Both selectors can still pick earlier checkpoints. The gallery's check mark refers to its own training process. The validation sets differ, so compare the columns on the same 80 messages using the Indonesian and English test buttons. For this model, download JSON. The existing gallery exports still include standalone HTML. To create an offline HTML tool for this four-language model, use the command below.

## Rechecking earlier failures

On the same [Places 01 messages](places-check.md) the two original English models routed 0/50 supported Indonesian requests and 23/50 and 20/50 in English. Their failures remain in the original report. The new checkpoint was trained separately on original examples with the same five labels. The diagnostic and the reported restaurant example were public before development. These counts help track regressions and do not estimate production accuracy.

| Language | Correct route | Wrong route | Held within scope | Directions correct | Ambiguous held | Off topic sent by mistake | Correct including reviews |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Indonesian | 33/50 | 0/50 | 17/50 | 8/10 | 14/15 | 4/15 | 58/80 |
| English | 29/50 | 0/50 | 21/50 | 6/10 | 13/15 | 2/15 | 55/80 |

The earlier Indonesian baseline reviewed every message, so its off-topic mistakes were zero. More coverage now comes with more false forwards. The separate English Field 01 check gave 17/24 decisions correct, including 10/16 supported messages correctly routed and 1/8 off-topic messages forwarded.

## A second set after freezing the model

[These 128 examples](../datasets/places-test.mjs) were written for this check. No user logs were collected. Each language includes four examples per intent, six ambiguous requests and six unrelated requests. The market's 93/128 includes 54 correctly routed requests out of 80 and 39 expected reviews out of 48. In particular, **all four French directions requests were missed**. More independent examples, including regional language and confusing requests, are needed before any deployment.

| Language | Correct route | Wrong route | Held within scope | Directions correct | Ambiguous held | Off topic sent by mistake | Correct including reviews |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Indonesian | 14/20 | 0/20 | 6/20 | 4/4 | 6/6 | 2/6 | 24/32 |
| English | 14/20 | 0/20 | 6/20 | 2/4 | 4/6 | 0/6 | 24/32 |
| Spanish | 14/20 | 0/20 | 6/20 | 2/4 | 4/6 | 0/6 | 24/32 |
| French | 12/20 | 0/20 | 8/20 | 0/4 | 4/6 | 1/6 | 21/32 |

## Training and reproduction

[Training data](../datasets/places.mjs) uses original MIT-licensed phrases with reusable names, types of venue and cities. Substitution creates 1,632 training examples, including 247 review requests. Related patterns and awkward combinations can occur. The examples have fewer independent meanings than their count suggests.

The [training script](../scripts/places-train.mjs) fits one linear classifier using words, word pairs and character fragments with the standard inference format. Each positive has a second pass with one fifth of its features masked. Each review request gets three passes with a uniform target over all labels to discourage overconfident responses. No phrase list or translation runs at prediction time.

We compared feature scales, missing-feature penalties, masking and review weights on 110 separate validation messages. The existing calibration criterion penalizes wrong routes and off-topic forwards. Across 20 epochs, it selected epoch 1 and a shared threshold of 0.70. Validation counted 89/110 correct decisions including expected reviews. The test checks for exact normalized duplicates across all five splits. Similar meanings can still overlap. Model scores express relative preference and may be overconfident.

Run from source with Node.js 22 or later. The first command reports the trained model's digest and validation counts. Only the optional `--write` flag replaces the checkpoint. The tests recompute the counts, digest, training output and both published copies.

```sh
node scripts/places-train.mjs
node scripts/places-train.mjs --html > spyrm-places.html
node scripts/places-check.mjs id public/places.json
node scripts/places-check.mjs en public/places.json
node --test tests/places-model.test.mjs tests/market.test.mjs
```

Use the [private evaluation guide](places-check.md#evaluate-your-own-messages-offline) to measure a separate sample from your intended use.
