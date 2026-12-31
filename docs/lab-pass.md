# Lab Pass

Open **Lab Pass** from the visitor site's Playground section. The default release includes one recorded Tool router experiment. You can compare its two models on your own English messages, inspect 24 public decisions and download the report and model weights. Typed messages stay in the browser. A new comparison in the browser does not launch any training jobs.

## What gets trained

The question is whether a candidate routes fewer unrelated messages into an inbox without losing correct routes, increasing wrong destinations or losing correct decisions overall. A failure is a completed result. No result from this queue can replace a model in the autonomous lab.

A bounded CPU worker runs Spyrm's six-role classification procedure. It does not use the autonomous lab's teacher or wait for artificial animation delays.

1. Echo sets up the run and Pip splits the 160 training examples. The reference is a fixed Pieces classifier fitted with seed 42.
2. Mist, Zip and Drift each search nine recipes with the same five folds and two presentation orders. Their three final fits use eight epochs and the 60 validation examples. Automatic mode selects a specialist on validation. A named request locks that specialist before the test. The other candidates are still trained.
3. Kip checks the locked pair on 60 separate messages, including 20 unrelated requests. It also runs [Field 01](field-tests.md) on 24 diagnostic prompts. Field 01 does not affect the result.

Use the real timestamps under **Recorded steps**. Small trials can finish before the next browser update. The report records the random seed, recipes, scores, choices, events and SHA-256 digests for the two models. A repeatedly viewed test set does not measure generalization to every inbox.

## Replay locally

Run these commands from the source directory with Node.js 22 or newer. Supply a new output filename each time. Use the seed and preference from the report to reproduce a different trial. The new run has its own ID and timestamps.

```sh
node pass/sample.mjs trial.json Auto 42
node --test tests/pass-release.test.mjs tests/pass-trial.test.mjs tests/pass-queue.test.mjs
```

The shipped record uses the Tool router in this release, a built-in reference and a fixed seed. The tests verify each exported model against its own exact digest. Fresh fits on different CPUs can differ in the last decimal places. The replay check allows an absolute difference of at most 1e-12 per fitted weight. It requires identical decisions on all 84 messages, identical scores and the same completed stages. Intermediate progress events are sampled at wall-clock intervals.

## Operator service

**Disabled by default.** The visitor server only answers reads. Its status endpoint reports disabled. Never route POST requests to a private lab. Requests need a separate service and a verified deployment. No official token, network, minimum holding or public origin is included in the source.

For the optional service, install its pinned dependencies and run its integration tests in a clean checkout.

```sh
npm ci --prefix pass --ignore-scripts --no-fund --no-audit
npm test --prefix pass
```

The integration tests use ephemeral signatures and local RPC fixtures. They never contact a chain or send a transaction. For a real integration, test a controlled network and verify the token, eligibility rules, finality support and holder journey before enabling any public route.

| Operator setting | Required value |
| --- | --- |
| SPYRM_PASS_ENABLED | 1 only after all rollout checks |
| SPYRM_ORIGIN | The exact HTTPS origin of the approved website |
| SPYRM_PASS_HOME | A new absolute private directory on persistent local storage, writable only by the service account |
| SPYRM_PASS_CHAIN | A supported EVM chain ID |
| SPYRM_PASS_RPC | A private HTTPS endpoint for that chain supporting finalized blocks and historical reads |
| SPYRM_PASS_TOKEN | The verified ERC-20 contract address on that chain |
| SPYRM_PASS_MIN_UNITS | Positive integer balance in smallest token units |

Run `node pass/service.mjs` as a dedicated unprivileged user. Keep its settings outside the source, static assets, shell history and web logs. Grant no access to the model workspaces, wallets or signing keys. Keep the service on 127.0.0.1 port 4946. Only proxy the four routes below on the same public HTTPS origin. Preserve the incoming Origin header. Disable caching and request body logging. Limit request size to 1 KiB, throttle by client at the proxy and apply a separate CPU and memory budget. Run one process per ledger with automatic restart and persistent storage.

| Route | Action |
| --- | --- |
| GET /lab-pass/status | Public eligibility settings and current result IDs |
| POST /lab-pass/challenge | Wallet address and preference from Auto, Mist, Zip or Drift |
| POST /lab-pass/request | A single-use nonce and signature |
| GET /lab-pass/jobs/{id} | Current progress or a public result including downloadable models |

### Eligibility and limits

- The first successful check in each UTC week pins the latest finalized block for that week. Start only after participants have had time to qualify. The snapshot persists across restarts. Someone who qualifies after that block must wait for the next snapshot. Show the actual block, balance threshold and contract before asking for a signature.
- A browser-injected EVM wallet signs a three-minute message bound to the origin, address, chain, contract, minimum, snapshot, week and strategy. This version supports ordinary externally owned accounts. The wallet is never asked to send a transaction, approve spending or supply a private key.
- After verification, the server checks both the pinned block and the latest balance through the configured RPC. The RPC provider receives the address. The local quota ledger stores a keyed per-week address tag. Public responses omit addresses, signatures and tags. A wallet limit cannot prevent one person from using multiple wallets.
- At most one completed or reserved request per eligible address per UTC week. At most four queued or running jobs, 16 submissions per rolling hour and 64 completed or reserved jobs per UTC week. One low-priority CPU process runs at a time with a 60-second limit. Technical failures release that wallet's weekly slot. The hourly cap still counts attempts.
- Public results expire after 28 days on the next healthy refresh. Download before then. The service recovers queued jobs, marks interrupted jobs failed and recognizes results saved immediately before a restart. Do not change token or threshold in place, delete a ledger to reset eligibility or share a state directory with another instance.
- Before rollout, verify signatures, failure and quota paths, active RPC balance reads, restart recovery, archive downloads and response times through the actual proxy. To close admission, remove the four proxy routes then stop the optional service. The default visitor site continues to show the archived trial.
