# Operating the research lab

Keep the lab private. A fresh local install stays offline by default. Start an online lab on one trusted machine with Node 22+, llama-completion and a compatible Qwen model as described in [agents](agents.md).

```sh
SPYRM_DISCOVERY=online npm start
```

Open Activity and Sources to inspect the catalog, imported subsets, model choices and failures. Select a swimmer or its row to filter the activity log. The 3D motion is a visual aid. Only the recorded tasks, timestamps, scores and worker results describe actual execution. Decisions share one local inference queue. The three classifier workers can fit simultaneously.

## Starting and recovering a private service

When started with `npm start` or `node server.mjs`, the server binds its loopback port and claims `.studio-lock` inside `SPYRM_HOME` before checking interrupted work. A duplicate launch on a different port is refused as well. If the lab is already managed by your login or service manager, open its existing URL. Use an independent workspace **and** port for a separate lab.

A clean exit releases the lock. On restart the new service can reclaim a recorded process ID when the operating system reports that it has exited. If the owner is ambiguous, a PID has been reused or the marker is unrecognized, startup stops. Check the service manager, the marker and the running processes before moving a stale marker aside. Never move the lock while a process might still be working. A stopped service can leave an incomplete run. Recovery records that interruption and removes temporary inputs.

This guard requires a trusted local directory, atomic directory rename and a shared process namespace. It cannot coordinate multiple hosts, independent containers, older versions or custom code calling the library constructors directly. Embedders must claim the same directory with `lockWorkspace` from `workspace.mjs` before constructing a lab and release it only after all workers have exited.

## Preserving training history

If the classifier or generative history fails its startup checks, the affected schedule stays paused. The classifier also pauses if its journal or automatic checkpoints are ahead of its stored cycle. The language scheduler refuses to create a replacement history if it finds experiments it owns with no history file. The local UI disables the affected switch. Automatic cleanup of older language experiments stays off while history is unavailable or its latest write has failed.

Stop the affected service, keep a separate copy of the current private directory and verify the last known-good backup. Restore the matching workspace in a separate path, including its referenced adapters, and use the matching release. Confirm the stored selections and both pause settings before resuming. A syntactically valid file can still contain incorrect information. Keep tested backups independent of this check.

### Back up and restore a stopped workspace

Use a private local disk and the same source release for each step. Stop both writers first, including any service manager that could restart them. Pausing a training schedule leaves the service running. The backup command uses the [workspace lock](#starting-and-recovering-a-private-service) and refuses a running service. Set `SPYRM_HOME` to the existing workspace if it is outside the usual `.spyrm` directory.

```sh
umask 077
mkdir -p runtime/backups
npm run --silent snapshot -- save runtime/backups/first
npm run --silent snapshot -- verify runtime/backups/first
npm run --silent snapshot -- restore runtime/backups/first runtime/restored-first
```

Each successful command prints a file count, byte count and SHA-256 digest of the manifest. Keep the digest with the release number in a separate trusted location. Check that all three digests match before using the restored folder. The file hashes detect changes relative to the manifest. Anyone able to replace the entire archive can also replace its manifest. Use only your own trusted copies.

The archive includes examples, classifier records, history and learned weights. It is private and unencrypted. Keep it off the website and out of version control. Protect a second copy on separate storage. Preserve the base models, lesson files, comparison pairs, environment and source release separately. Temporary inputs, unfinished drafts and links can block a backup. Check the original workspace before retrying. Do not remove the only copy of a file to make a check pass.

Both save and restore require a new directory with an existing parent. No command replaces an existing workspace. A restore verifies the archive before creating files and checks the new copy before releasing the lock. If interrupted, keep the damaged copy closed and try again with a new directory. Restoring a folder does not start training. The original schedule settings are preserved. Confirm the selections, slot availability and enabled schedules before switching services. Only start the replacement when the original is stopped.

## Language service

Follow [the course setup](field-lab.md) for the second schedule. `npm run doctor -- --full --probe` performs an offline readiness check and runs one instructor decision. Run the probe when the workers are idle. On a server, use a service account without shell access to other projects. Give the lab read-only access to its own code, executables and model files, a private writable workspace and local temporary storage. The language job can run with outbound networking disabled. Give only the intake helper internet access if using public classifier discovery.

Before upgrading, let any running job finish and stop the single service. Back up the complete private workspace and record the release, runtime and model digests. Install the code and verified lessons together. Restart one service against the intended workspace, check both schedules, independent pause states, counts and latest selections. Confirm the two [publisher feeds](public-site.md) are fresh before switching a visitor release. Never run two labs against one private workspace. To roll back, stop the new process and restore the previous release and a matching backup in a separate directory. Preserve the newer workspace until every private result is accounted for.

## Separate network helper

For a server, keep the lab on loopback and use a private Unix socket. Run `node intake.mjs` as an unprivileged user with read access to the code and bundled examples and no access to the lab workspace. Specify an absolute `SPYRM_DISCOVERY_SOCKET` inside a dedicated runtime directory. Share access to that socket (mode 0660) with the lab using a group. Set the same socket path for the lab. The helper uses HTTPS and fixed source templates. Only keys and progress go into its requests and the lab can retain its outbound network restrictions. The helper returns the approved subset and provenance. Give each service its own restart policy. Stop the old lab before using the same workspace for a new instance.

Discovery runs at the start of eligible cycles. After the first import, the next scan is due in a minute. Subsequent successful imports are spaced six hours apart. A failed fetch is visible in the archive. The service defers scanning for fifteen minutes and continues on indexed data. A catalog with no matches is checked again after twelve hours. Discovery stops at sixteen external datasets per workspace. The research loop keeps comparing those and the bundled tasks. See [selection, filtering and licensing](discovery.md).

## What the classifier lab remembers

- Up to 80 recent cycles include observations recorded in time order. Legacy summaries do not contain replay events. Closing an active service can leave an incomplete trace. Interrupted cycles have no invented completion or missing decisions.
- Up to 90 UTC dates have cumulative daily reports. The current day is in progress. The migration day may be partial. A retained score is the last test of that checkpoint. Training choices never use held-out scores.
- Scores in Playground refer to validation on the same split for both classifiers. The champion passed the lab's selection rule. A competing model is for inspection and may have been rejected. Some datasets initially have only one released model. The latest eight distinct checkpoints per task are retained in the gallery. Each download is a snapshot.
- Manual imports and manual corrections stay out of the gallery. Dropping a run from the lab does not withdraw an already generated gallery snapshot or public export. Keep backups of the complete private workspace and monitor free space. The source archive excludes those records.

## Standalone Playground

```sh
node scripts/playground.mjs ./out-playground
```

Pass a new directory. For a different workspace specify `SPYRM_HOME`. Preview the folder with a static HTTP server rooted at that directory. The site expects root-relative URLs. Host only that output if you decide to publish it. No Node service or API is required for the exported copy. Prediction runs on the device. Uploaded weights and their vocabulary, public example messages, notices and attribution are visible in that copy. Review the source licenses before sharing. Export a new snapshot when you want newer results.

For an offline file use the HTML download on an individual model. The JSON file contains the sparse vocabulary, coefficients, threshold, source and label list for `predict` from `engine/features.mjs`.
