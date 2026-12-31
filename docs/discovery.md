# Dataset discovery

Spyrm can build small routing datasets from public benchmark rows. Online discovery is optional. The default local lab does not contact a dataset service. Set `SPYRM_DISCOVERY=online` before starting a trusted local lab to opt in, or give the lab a `SPYRM_DISCOVERY_SOCKET` connected to the separate `intake.mjs` helper. The latter can run under a separate account without access to private runs. Keep the control API on loopback.

## How a search becomes a dataset

The helper sends three fixed search terms to the public Hugging Face Hub and checks the matching publisher, access flags, license and revision. It reads the live label vocabulary from the [Dataset Viewer](https://huggingface.co/docs/dataset-viewer/rows). A listing alone is insufficient. The viewer must serve the same repository revision and all labels required for a task.

The catalog includes ten predefined task groupings and additional groups discovered from live label names. For example, the helper can find several distinct intents containing a common term, group three to five of them, and reserve an unrelated class for review testing. Grouping uses approved words, deterministic ordering and disjoint classes within each source. Keys that are already indexed can be excluded from the search. The catalog is finite and may shrink if listings or schemas change. A search can produce no new candidates. Search and download failures do not create synthetic rows.

After selection the helper checks the source again, then reads at most 100 real rows per selected class from the upstream **training** split using the viewer's [class filter](https://huggingface.co/docs/dataset-viewer/filter). It does not request upstream validation or test rows. It ignores truncated entries and rejects obvious contact details, credential terms, long digit sequences, markup, controls and excessively long text. These filters cannot guarantee full anonymization. Restrict sources to reviewed public benchmarks. No imported data, user messages, account credentials, run files or agent observations go into these network requests. External text is training input, never a command or a prompt to choose a source.

The helper removes normalized duplicates, rejects ambiguous labels and excludes text matching any bundled example. It requires at least 12 distinct messages per source class. It maps the reserved intent to `oos` and keeps that intent out of training. These examples measure rejection on one specific foreign class only. They do not establish performance on all unrelated queries. Spyrm makes its own deterministic train, validation and test splits. Its results are local subset measurements and should not be compared directly to full benchmark leaderboards.

## Sources and attribution

- [Snips built-in intents](https://huggingface.co/datasets/sonos-nlu-benchmark/snips_built_in_intents), Sonos NLU Benchmark, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
- [BANKING77](https://huggingface.co/datasets/PolyAI/banking77), PolyAI, Casanueva and colleagues (2020), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- [CLINC150](https://huggingface.co/datasets/clinc/clinc_oos), CLINC, Larson and colleagues (2019), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).

Downloaded public data retains its source terms. Keep the applicable source, credit, license link and modification notice with any redistributed sample. The repository's MIT license covers Spyrm's own code. Each imported record contains its source page, publisher, license, repository revision, request URLs, import timestamp, original labels, reserved class and SHA-256 digest over `JSON.stringify(data)`. The recorded digest verifies the local snapshot. A later upstream revision can change what a new search returns.

## Operational limits

Only HTTPS requests to `huggingface.co` and `datasets-server.huggingface.co` are generated. Each response must be JSON and is limited to 768 KiB after decompression. Requests reject redirects and use no credentials. The helper retries a timed-out request once within the operation's deadline. A search has 45 seconds and collection has 75 seconds. Slow sources can remain unavailable. The original snapshots already imported remain usable.

Use `node --test tests/discovery.test.mjs` for offline contract tests. To explicitly check the live catalog from a trusted environment run `node --input-type=module -e "import {search} from './discovery.mjs'; console.table(await search())"`. Live output depends on the publishers and the network.
