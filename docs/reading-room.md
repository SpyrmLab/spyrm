# Read blind

Open [the reading exercise](http://127.0.0.1:4940/read.html) in a visitor preview or use [the private lab](http://127.0.0.1:4937/read.html). Read the request and both recorded answers. The two systems start from the same Qwen2.5-0.5B-Instruct weights. Choose A, B, a tie or reveal the names without choosing. A match after trimming outer whitespace is shown once and counted separately. The notes underneath each result offer a way to check the answers. A fluent response can still be wrong.

Use **Highlight differences** on closely related drafts. Both columns use the same underline. It marks changes in the wording, including omissions. The toggle stays hidden when the answers match, the browser cannot separate words or a rewrite shares too little text. It leaves the recorded text, votes and model outputs unchanged.

The browser shuffles A and B for each question. A choice locks when the names appear. The six positions above the question let you revisit previous choices. Switching language or seed changes the six pairs and preserves the earlier choices until you reload. No sign-in, upload, server count or model changes occur. The downloadable JSON identifies every answer, so this exercise relies on readers choosing before looking at the evidence.

After revealing a pair, **Copy blind link** shares the request, language and recorded pair. The recipient gets a new shuffle and an empty score. The link contains a short recording ID in the fragment. No choices, prompts, tracking parameters or model labels go into the link. If the recordings change, the page offers a fresh round. Opening a link does not change the saved language. If copying is unavailable, use the selected address below the button. A loopback link only works on a device running that preview.

The browser checks the shape of the exercise before showing either side. On HTTPS and localhost, browsers with Web Crypto also check every answer against its recorded digest. If a download is damaged, select **Refresh** to fetch a fresh copy. These checks use only the files served by this site.

## What the exercise shows

The six original requests appear in nine languages. The writing requests ask for a story and a note with several simultaneous constraints. Other questions ask for filtered names, a small JSON record, a multistep calculation and a conclusion from incomplete information.

| Training mixture | Question | What a careful reader can look for |
| --- | --- | --- |
| Echo | Underwater railway | Four sentences, first-person point of view, an audible ending |
| Pip | Shells | Lio, Una, Ima in that order |
| Mist | Museum | `{"parts":4,"year":2007}` with number values |
| Zip | Seedlings | 48 − 12 − 15 = 21 |
| Drift | Lighthouse | Three sentences, opening apology, one mention of the compass, closing question |
| Kip | Arrivals | Nila and Uma are both earlier than Ryo. Their relative order is unknown. |

The names identify the six first-visit training mixtures in the [Members benchmark](field-benchmark.md). The saved pair for each mixture uses the same training seed, examples, prompt, token budget and greedy decoding with the two native engines. Review answers and hints are absent from generation. Both seeds, 42 and 91, are included. A total of 24 adapters from that study generate 216 answers here. There is no additional fitting. A translation is another version of the same question. The exercise cannot measure overall writing quality, language fluency or reasoning accuracy. These original requests stay separate from the results on sourced evaluation sets. No preference data is bundled.

Once you have revealed an answer, you can open a separate Echo Studio response when available. The Qwen3.5-4B instructor gets the same original request with Studio’s automatic language hint enabled. It sees neither recorded answer. It generates once per language per question, for up to 256 tokens, without a repair pass. Each seed shows that same instructor response. The instructor has a different size and decoding method. It is excluded from the comparison and from your score.

## Run the exercise locally

Complete `npm run compare -- members` following [the benchmark guide](field-benchmark.md). Use the same Python, model, Pythia 1.3.1 executable and private directory. In a fresh checkout with the default paths, run the following from the project root.

```sh
set -e
umask 077
D="${SPYRM_EVALUATIONS:-runtime/comparisons}/members"
export RAYON_NUM_THREADS=2 VECLIB_MAXIMUM_THREADS=2 TOKENIZERS_PARALLELISM=false
read_comparison() {
  runtime/venv/bin/python -B scripts/reading_room.py \
    --pythia "$SPYRM_PYTHIA" --members "$D/report.json" --work "$D/work" \
    --cache "$D/reading" "$@"
}
read_comparison --plan
read_comparison
node scripts/reader-export.mjs "$D/reading" "$D/answers.json" "$D/report.json"
```

Use `--base PATH` with both Python calls for a non-default model. The plan checks the prompt file, model, seed and adapter hashes. Use the report from your own Members run. If a run stops, rerun the Python command with the same setup to resume. Changing prompts, models or code calls for another output directory. The export refuses an existing destination. It checks the data and raw text digests against the run records. Inspect the text privately. The site never reloads a training cache.


To include the 54 optional answers, configure the Qwen3.5-4B teacher as described in [the field lab](field-lab.md). Leave the training slot free. The program runs a private instance of the Studio composer. It fingerprints the weights and runner for resuming, and never reads the contents of a user's lab.

```sh
node scripts/room-instructor.mjs "$D/studio.json" --plan
node scripts/room-instructor.mjs "$D/studio.json"
node scripts/reader-export.mjs "$D/reading" "$D/with-studio.json" "$D/report.json" "$D/studio.json"
```

## Compare the six agents with the instructor

Choose **Agents × 4B** to read a separate set of pairs. Each saved Spyrm adapter answers its own question across nine languages. The instructor side reuses the 54 answers above. If you already opened those responses, you may recognize them. The result shows the agent, cycle, review status and any response that reached the limit. Use this comparison to inspect mistakes. It is a different experiment from the equal-size Members comparison.

The two sides use automatic language hints and a 256-token limit in Studio. They see the request once, never see one another's answers and do not receive the hints shown to readers. Training data, model size, tokenizer and decoding can differ. The selected adapter or latest available reviewed trial is checked against the [independent exam](field-benchmark.md#examine-the-six-local-models). A trial that failed to replace a selected model stays labeled as experimental.

For a private recording, use the same idle language lab or snapshot as that exam. Keep the instructor answers above. Run the following with your actual lab path and exam report.

```sh
lab="${SPYRM_HOME:-.spyrm}"
exam=runtime/crew-01/report.json
node scripts/room-agents.mjs "$lab" "$D/school.json" --plan
node scripts/room-agents.mjs "$lab" "$D/school.json"
node scripts/reader-export.mjs "$D/reading" "$D/complete.json" "$D/report.json" \
  "$D/studio.json" "$D/school.json" "$exam"
```

The recorder copies six reviewed checkpoints into a temporary workspace, checks them against the local lesson and original question files, then removes the scratch copy. It never edits the source lab. Protect the scratch folder as you would any private training session. Before choosing to include a recording in a site build, read every answer. A build with both modes needs the matching exam in `public/samples.json`. The student answers and instructor answers stay separate from the direct comparison with Pythia.
