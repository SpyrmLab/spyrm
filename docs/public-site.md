# Live visitor site

The research lab holds the private workspace. Only the visitor process belongs behind an HTTPS endpoint. They run independently. This example keeps both on loopback for a local preview.

## Preview

For a quick rehearsal, leave the private lab running and use `npm run preview` in a second terminal. Open [the visitor view](http://127.0.0.1:4940/). Press Ctrl+C to discard the temporary build and close the visitor view without stopping training. Both feeds default to the private lab at 4937. For a separate loopback tunnel on port 4939, use `LAB_PORT=4939 SPYRM_RESEARCH_PORT=4937 npm run preview`. Keep the visitor port distinct. If 4940 is occupied, choose another with `PORT=4950`. The local rehearsal ignores public site identity settings, serves only on loopback and needs no domain.

### Rehearse the production split

Run Node 22 or 24 with the zip utility installed. Start a local lab with `npm start` and follow [agent setup](agents.md) to enable the six workers. In another terminal, build the visitor directory and start one publisher.

```sh
mkdir -p out/feed
node broadcast/build.mjs out/website
LAB_PORT=4937 SPYRM_FEED="$PWD/out/feed" node broadcast/publish.mjs
```

For the language feed, start one more process. Set the loopback port to the service that runs [automatic language training](field-lab.md). It can differ from the classifier port. An absent language feed stays offline. The site still offers saved samples and the benchmark.

```sh
SPYRM_RESEARCH_PORT=4937 SPYRM_FEED="$PWD/out/feed" node broadcast/research.mjs
```

Run the visitor service in another terminal in the same checkout.

```sh
SPYRM_SITE="$PWD/out/website" SPYRM_FEED="$PWD/out/feed" PORT=4940 node broadcast/serve.mjs
```

Visit [the live lab](http://127.0.0.1:4940/), [the language lab](http://127.0.0.1:4940/research.html), [the Playground](http://127.0.0.1:4940/playground.html), [browser training](http://127.0.0.1:4940/teach.html), and [the source page](http://127.0.0.1:4940/source/). Use a new directory for each build. To attach a public GitHub repository, set `SPYRM_REPOSITORY` to its HTTPS URL while building.

### Serve downloads

The [download page](http://127.0.0.1:4940/download/) includes the local offline trainer and the exact source archive. To offer [desktop previews](releases.md), mount the matching release directory read-only and start the visitor server with the additional variable.

```sh
SPYRM_SITE="$PWD/out/website" SPYRM_FEED="$PWD/out/feed" \
  SPYRM_DOWNLOADS="$PWD/out/release" PORT=4940 node broadcast/serve.mjs
```

Only the platform names listed in the validated index are served. Unknown paths and links are rejected. The server matches the source and offline hashes, then checks each platform file before listening. A configured but invalid directory stops startup. Omit the variable to offer just the trainer and source. For a loopback rehearsal with packages, use `SPYRM_DOWNLOADS="$PWD/out/release" npm run preview`. Keep this directory immutable for the service lifetime. Restart with the new website and new packages together. Preserve Range and Content-Disposition through any reverse proxy.

## Optional guest sessions

The default visitor service is read-only. The static [Library](library.md) can search files, run a browser model, accept a model link and export a router without a relay. Its `/api/library` response lists no native models, devices or run IDs. Never route `/api/library/chat`, `/api/desktop/` or private training endpoints to the lab from a public address.

To rehearse live invitations, start the **visitor process** with `SPYRM_ROOMS=1`. Add `SPYRM_DIRECTORY=1` only when public discovery is intended. Both switches default to off. The second switch requires the first. Running on loopback keeps invitations on the same computer. For a remote guest, set the canonical `SPYRM_ORIGIN` when building, serve that exact HTTPS origin and preserve the host header. A private lab can use the same switches for testing two tabs on one computer. The packaged desktop always disables live rooms.

An enabled relay additionally accepts `POST /rooms` only for the exact path, JSON, matching origin and approved host. Preserve `Origin` and `Host`, limit bodies to 32 KiB and allow at least 15 seconds for a long poll. Keep every other write blocked. Disable body logging. The relay keeps a maximum of 64 live sessions in one process. Hosts and guests must reach the same process. A process restart ends its sessions. Configure rate and concurrency limits at the edge for the actual deployment. Behind a reverse proxy several guests can share one local rate limit. Do not trust arbitrary forwarded addresses.

Test a private invitation in two separate browsers. Check that the same six digits appear, reject an unintended guest, admit the expected one on a fresh link, ask a question, revoke access and try the spent link again. When the directory is enabled, confirm that it starts empty, requires a deliberate listing, hides the listing on the first claim and removes it after stop or expiry. Revoke a guest by stopping the session. To disable the feature, restart the visitor process without either variable.

## Release checks

Use a fresh output directory for each build. Set three public environment values when an identity is available. `SPYRM_ORIGIN` is the HTTPS site origin without a path or port. `SPYRM_REPOSITORY` is the HTTPS GitHub owner and repository URL. `SPYRM_X` is the public handle. No credentials are needed. With no origin the server returns a robots exclusion rule and no sitemap. With an origin it serves a sitemap, canonical links and a share card. Only the public build gets these links.

```sh
npm run preflight -- out/website out/feed
# After setting the three variables, build into a new directory.
node broadcast/build.mjs out/release
npm run preflight -- out/release out/feed --launch
```

The local check needs unzip. It compares the archive byte for byte with the matching checkout, validates static assets, studies and recorded answers, and checks gallery models and their HTML exports. Launch mode additionally checks the public identity, both fresh feeds, enabled schedules without a paused or error state, records from both labs and at least one downloadable classifier. The default check also works with paused labs. This checks local files. Test DNS, TLS, compression, streaming through the final proxy and the public URLs separately.

## Browser smoke test

The results menu shows the 24 most recent language cycles at most. Each option includes the task or agent name. When an agent has an individual experiment in that window, choose its name in the activity strip to inspect its history and five per-skill comparisons. The cyan marker shows the history filter. The green marker always follows the running job. **Back to latest** clears the filter and resumes following new results. The six recorded examples below the activity strip are independent of the live feed.

Run this optional check against a local visitor build with both feeds. It creates fresh browser profiles and uses the public pages at 1440, 390 and 320 CSS pixels. It exercises all nine locales, both color schemes, available agent histories, the six saved examples, the three views of a recorded agent exam when present, every benchmark, a Playground message, training in a browser worker and the archive checksum. The test interrupts the gallery, a study and a CPU comparison, then checks retries with both touch and keyboard input. It verifies that grouped math counts fit the smallest screen. Browser training here runs inside a temporary tab. The check has no access to private training endpoints.

Use a development checkout for the optional Playwright install. Production and the main test suite have no npm dependencies.

```sh
npm install --no-save --package-lock=false playwright-core
npx --no-install playwright-core install chromium firefox webkit
npm run test:browser -- chromium 4940
npm run test:browser -- firefox 4940
npm run test:browser -- webkit 4940
```

The default port is 4940. Set `SPYRM_TEST_BROWSER` to a compatible local executable if needed. This test requests reduced motion for repeatability. Check animation on a real display separately.

## Boundaries

- The publisher opens a single event stream from the private lab, reads its archive and downloads only gallery models with an approved origin. No visitor can choose the upstream request. It validates model digests against the private catalog before making a public copy. The public copy omits the private query list and contains provenance. The public model ID is the SHA-256 of the exact filtered JSON. Source filtering can change this ID. The private mapping stays in memory and is rebuilt after a publisher restart. Rerun the matching publisher on an older feed before serving the new release. Preflight checks every published model ID against the actual bytes.
- The public service has no outbound client. It serves a fixed set of files, incoming events, daily reports, audited gallery data and downloadable artifacts. GET and HEAD are the only accepted methods in the default configuration. The opt-in [guest relay](#optional-guest-sessions) has one write endpoint. Serving the entire checkout would expose unintended files.
- No manual run, private import, chat, internal run ID, optimizer memory, user prompt, test message list or control operation is published. Approved gallery models intentionally contain readable vocabulary and public example inputs. The computation view uses feature numbers. Traces, timings, class labels, public source revisions and sample counts come from the actual experiment.
- The separate language publisher polls the local service about every 1.8 seconds during activity and 7 seconds at rest. It saves only allowlisted measurements, task identifiers and decisions. The site expires the live indicator after 45 seconds. The examples under the language feed are fixed recordings of predefined requests. They do not change when a live job ends.
- The home page subscribes to `/api/agents/events?lessons=1`. A named `lesson` event carries the same small progress record as `/api/research?view=pulse` on the existing connection. Plain subscriptions keep their original format. The page falls back to HTTP when the extra events are absent. Only classifier messages and the heartbeat reset the classifier watchdog.
- One classifier event stream feeds all visitors. The publisher refreshes the snapshot on upstream heartbeats. The site marks stale data offline after 44 seconds. It can serve the last public models while disconnected. A browser that stops receiving frames or heartbeat events for 45 seconds marks the stream offline and reconnects. A failed model sync leaves the last validated gallery in place. A standby agent has a scheduled wake time. An offline agent has no live connection.
- In the Playground the browser fetches weights and evaluates text locally. Model comparisons use validation scores, while the Observatory reports separate test results. Each dataset needs at least two distinct checkpoints for a side-by-side comparison. Downloaded HTML is an offline classifier.
- Browser training runs the CPU classifier in a dedicated module worker. No message text or model updates enter the public service. Keep the downloaded file private if the training messages contain sensitive vocabulary.
- Keep unpublished drafts outside the source tree. The source packager checks the six gallery prompts, the recording fields and answer digests in both `samples.json` and `reading.json`. If the reading room includes a student comparison, it must use the same six checkpoints as the agent exam. Review the actual text before adding it. A matching digest checks consistency and cannot establish authorship or safety.
- The MIT source ZIP is made from the explicit manifest in `scripts/package.mjs`. Its digest and optional repository URL appear at `/release.json`. The package contains licensed examples, source, tests and artwork. External LLM weights, runtime credentials and private workspaces are excluded.
- The private lab and visitor build stage the same files in a private temporary directory. They use fixed timestamps, order and file permissions so a fresh checkout can reproduce the ZIP using the same version and build of Info-ZIP. A different compressor can change the digest. Run preflight to compare the extracted files with the intended source. Restart the lab after updating code to discard its in-memory archive.

## Hosting

Use distinct system accounts. The publisher needs loopback access to the private lab and write access to the projection directory. Give the visitor service read access only to the release and projection directories. It can listen on a Unix socket by setting `SPYRM_SITE_SOCKET` to a path in a dedicated runtime directory. This allows a host to restrict its address families to Unix sockets and exclude the private lab from its network namespace. Share the socket with an HTTPS frontend using its group. Expose only that socket to the frontend and disable response buffering for event streams. Do not route traffic to the training server.

Before opening access, inspect the release ZIP, exercise the offline/recovery state, test the gallery and verify the public origin rejects every write. Capacity-test the chosen host and tune the connection limit to its memory and bandwidth. The sample service limits concurrent streams to 450 per process. This cap is a safeguard, not a throughput measurement.

### Test HTTPS before directing visitors to the site

You can check an actual reverse proxy on the same host before changing DNS. Keep the production identity and private keys outside source control. For a rehearsal, use a fresh build with a reserved test hostname, a separate port and a temporary certificate. The first command assumes you prepared a new release directory with `SPYRM_ORIGIN=https://spyrm.test` and example X and repository values as in the release checks. Remove those values when building the real release.

Here is a minimal visitor backend using a Unix socket. Run the publisher processes as described above. Create a private, group-accessible directory for the socket. On Linux a service manager can allocate a fresh runtime directory per service start. Avoid sharing a directory with the private lab. The visitor account needs read access to the release and feed plus write access to its socket directory. The proxy needs access to the socket only.

```sh
SPYRM_SITE="$PWD/out/website" SPYRM_FEED="$PWD/out/feed" \
  SPYRM_SITE_SOCKET=/run/spyrm-web/site.sock node broadcast/serve.mjs
```

The following example is for a standalone [Caddy test instance](https://caddyserver.com/docs/caddyfile/options). Replace the certificate paths with an existing test key pair for `spyrm.test` and adjust the socket path to match the backend. Use an isolated working directory. [Caddy's reverse proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy) streams the event response. Keep compression at the visitor service to avoid changing stream behavior.

```caddyfile
{
    admin off
    auto_https off
    skip_install_trust
    persist_config off
    servers {
        protocols h1 h2
    }
}

https://spyrm.test:14943 {
    bind 127.0.0.1
    tls ./local.crt ./local.key
    reverse_proxy unix//run/spyrm-web/site.sock
}
```

After starting the test instance, run the following from the matching Spyrm checkout. Provide the path to the test CA certificate or the self-signed test certificate, keeping the private key with the proxy. This check applies trust only to this connection.

```sh
npm run preflight -- out/website out/feed --launch
npm run test:https -- out/website 14943 /path/to/local.crt
```

The HTTPS check always connects to IPv4 loopback. It uses the origin in the release for TLS verification and the HTTP authority. It requires HTTP/2, compares every published asset against the local release, waits for a live event and a further event or heartbeat, and checks the current language feed. Event times start when the response headers arrive. A local result cannot establish public availability, performance across the internet or DNS correctness. Close the temporary proxy and backend when done. Never expose this test configuration to visitors.

When an approved production frontend is on the same machine, accepts the configured hostname on loopback and already has a publicly trusted certificate, omit the test certificate and use its local HTTPS port. Verify the public address separately after cutover.

### Check concurrent readers locally

After the publisher has produced a live snapshot and a complete model gallery, run `npm run visitors -- out/website /path/to/feed 64 10` with the two output directories. The command starts a short-lived visitor process on a random loopback port. It only reads those directories. Each reader opens an event stream and requests five pages or JSON responses, including a second request to the live endpoint. The last two arguments set the number of readers (1–160) and the observation window after the burst (2–30 seconds).

The report includes time to first event, completed requests, event counts, server CPU time and peak resident memory. Latencies are in milliseconds. A quiet stream may receive only its initial snapshot. Use a live training interval to measure multiple events. This checks local delivery, excluding the public network, HTTPS frontend and browser rendering. Test the actual delivery path separately before launch.

See [data discovery and attribution](discovery.md), [operations](operations.md) and [the local API](api.md).

### Download pressure

On a stable copy of the visitor release and feed, run `npm run visitors:models -- out/website /path/to/feed`. This starts a short-lived loopback server. Three rounds request the JSON and HTML file for each published model with up to 28 concurrent downloads. Each response is checked against its corresponding file, byte for byte by SHA-256. A separate client samples the small status endpoint through all three rounds. It can return a valid offline status. Use the main visitor test for live stream continuity.

The first round starts with a cold model cache. Later rounds can reuse files. Each visitor process authorizes requests against the current gallery, shares concurrent reads of the same file, compresses at most four new models concurrently and keeps up to 24 MiB or 192 records of model data. Memory figures measure sampled resident set growth above the starting process size, including temporary buffers. They do not represent total memory. The measurements cover this host and its loopback interface. Browser rendering, remote latency and a production reverse proxy require separate checks.
