# Local security and privacy

## Reporting

Report suspected vulnerabilities through **Security → Report a vulnerability** on the official repository when private reporting is available. If that option is missing, ask [@SpyrmLab](https://x.com/SpyrmLab) for a private channel without describing the issue. Never post a proof of concept, launch link, personal data, real messages, recovery phrase or access key publicly. Include only the affected version, environment, impact and a minimal synthetic reproduction in the private report.

## Choose the right boundary

- **Source lab** runs on loopback with no accounts, authentication or transport encryption. Other local processes and users may reach it. Use a trusted single-user machine. Keep this service outside proxies and tunnels.
- **Desktop preview** adds a random loopback port and one-time launch link, followed by a session cookie and browser origin checks. The native Mac window uses a temporary browser profile. The other platforms use the system browser. Anyone who can access that local session or read the workspace may see its data. Treat the entire device and its local services as trusted. Quit the launcher to end a session.
- **Offline HTML** has no server and embeds the training code. Open copies from a trusted source. It can save user-initiated downloads. Exporting weights or a portable tool can expose learned vocabulary.
- **Visitor site** serves filtered data and verified downloads. Keep the release directory read-only, separate from the private lab and writable feed. Only the visitor service should be exposed over HTTPS. Optional requests use a separate limited service and remain off by default.

## Echo Library

The [Library](docs/library.md) parses untrusted files and model content. Start with a trusted source, use a current browser and keep private material out of shared sessions. Document text can contain misleading instructions. Inspect original passages and keep human review for important decisions. Generated replies are plain text. The reader cannot run macros, open a document link or execute a shell command.

- The browser keeps the document index and conversation in the tab. The native private route receives only the question, its prompt context and selected excerpts. A local program may still leave sensitive traces in swap, crash reports or backups. Stop a session and close the tab to clear its in-memory state.
- MLX and PyTorch Library questions use an anonymous local pipe. At most one model can remain loaded for 45 seconds after a turn. The program starts a new generation context for each call. The helper process, tokenizer and OS can retain memory. Set `SPYRM_CHAT_CACHE=0` before startup to disable reuse. **Release memory** requests early shutdown of the idle model used by this tab.
- Model downloads require a user action. The built-in catalog uses fixed artifact digests. A matching digest identifies bytes, without establishing the safety of an upstream model or a third-party adapter. Catalog downloads contact Hugging Face and its delivery hosts. The desktop model store requires its local session and checks the final file before use. Protect the desktop data folder.
- A router link can contain vocabulary and the entire decision function. Review the labels and training sources before sharing. Treat invitations as secrets. A guest sends each question to another person’s computer. The host can read, record and share the exchange. A person with an invitation can race the intended guest. Verify the displayed digits privately. End the session on a mismatch.
- The optional guest relay requires same-origin requests and expires sessions. It trusts the page and its operator. Do not enable public discovery without capacity controls and a way to address abuse. Never log bodies or full invitation links. Do not forward the desktop or training service. [Operator notes](docs/public-site.md#optional-guest-sessions) describe the separate switches.

## Protect the workspace

- Use reviewed, consented data stripped of credentials and personal identifiers. Only import files you understand. The UI displays imported text as text. Tool names are labels and never executed.
- Private datasets, reports, edits and weights are stored on disk without application-level encryption. Use OS access controls and disk encryption. Removing an item in the lab does not erase backups, previous downloads, clipboard history or files saved by the CLI.
- Chat uses the configured local model. Recent turns and run metadata go to that process. Qwen may use a short-lived prompt file in a private temporary directory. A crash can leave temporary files behind. Mentor mode includes a validation message. Generated output can be wrong. Review the metrics and suggested settings.
- Only use trusted local executables, model directories, adapters, exports and Node.js sources. Keep data out of `public/`. The source ZIP includes a fixed manifest, including any local modifications to its listed files. Inspect it before sharing. Exported HTML is executable code and its vocabulary can reveal training terms.
- The app limits request sizes and job concurrency. It cannot prevent resource exhaustion by a malicious local client. Keep human review for misroutes and sensitive operations.

For a suspected bad download, stop using the file and record its version and hash. Review the [distribution checks](docs/releases.md#verify-a-file). Keep OS protections enabled.

## Public dataset and model boundaries

Dataset discovery is opt-in. Only a bounded set of preapproved sources is eligible. No uploaded scripts or remote model code run. The helper checks both the Hub metadata and the revision returned by the dataset viewer. External rows are untrusted text. Review the source and sample terms before sharing any weights. A sparse model contains readable vocabulary. Serving the lab itself publicly would expose control endpoints. Publish only a reviewed [Playground export](docs/operations.md) or the isolated [visitor site](docs/public-site.md). Review the public catalog, download files and source archive first. Keep the visitor service isolated from the private API and restrict its filesystem access. Training in the browser stays in the tab. Any exported weights can reveal the vocabulary of your examples.

## Language training

Studio sends drafts, quoted passages and requested checks to local subprocesses. Keep private workspaces, crash reports, temporary files and any reviewer exports on a trusted device. Disable public access to the training service. The public language publisher copies filtered automatic measurements. It cannot accept visitor text. Inspect the fixed recordings in `public/samples.json` before a release. Keep private blind-review files outside the source, visitor build and feed directories.

The optional [language setup](docs/field-lab.md) downloads versioned models and datasets separately. Verify their digests and licenses before use. The local model can copy text, miss constraints or produce inaccurate answers even with a passing score. Treat generated passages, drafts, adapters and weights as untrusted content. Never execute an answer as a command.
