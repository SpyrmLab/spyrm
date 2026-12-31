# Local tools and editor setup

[Studio tools](https://spyrmlab.github.io/spyrm/studio.html#tools) · [Data flow](../integrations/media.mjs) · [MCP implementation](../integrations/mcp.mjs)

## Choose a workspace

The hosted page can check a desktop archive, read text with an available local system voice and transfer a draft to the browser chat. The download menu links to the published **0.29.0** preview for six targets. That version predates these source tools. Check the architecture in your operating system. A matching SHA-256 checks file integrity against the listed build. It cannot establish publisher identity. Keep platform protections enabled.

For local file analysis or code proposals, use a current source checkout and Node.js 22 or later. Close any active desktop session first. Run `npm run tools` to open a private loopback session with autonomous training off. Keep the one-use launch link private. Set optional variables before starting the session. These examples use POSIX shell syntax.

```sh
export SPYRM_TEACHER=/absolute/path/to/qwen3.5.gguf
export SPYRM_WHISPER=/absolute/path/to/ggml-tiny.bin
npm run tools
```

- **Image** accepts PNG and JPEG. On macOS the local Swift helper uses Apple Vision to read text and suggest up to five scene labels. Running from source requires Swift or an absolute path to a compiled helper in `SPYRM_VISION`. Fast OCR works best with clear printed text. The scene tags can be empty. For text-only OCR on any platform install Tesseract, put it on PATH and set `SPYRM_OCR=tesseract`.
- **Audio** needs whisper.cpp's `whisper-cli` on PATH and local model weights. Use mono 16-bit PCM WAV at 16 kHz. Choose a multilingual model for Indonesian. The reader transcribes one file at a time and does not access the microphone.
- **Read aloud** uses only voices reported as local by the browser. Some systems expose none. Check names, numbers and punctuation before sending a draft to Echo Pro. Image labels are tentative categories. There is no visual question answering.
- **Code review** requires local `llama-completion` and the teacher above. Give it a JavaScript module of up to 2,400 characters and a short request. It can make two attempts, checking syntax with Node. The proposed change can still be wrong. Review the edit, then run tests in a disposable workspace. The tool cannot edit the repository, execute a proposal, install packages or run a test suite.

The private session sends selected input to the loopback process. Media files are capped at 2.2 MB and temporarily written on this computer. The reader requests cleanup after completion, cancellation or error. A crash may leave a temporary copy. Prefer non-sensitive test data. You can also use `node integrations/media.mjs FILE` directly. Software downloads and editor services have their own network and privacy policies.

## Connect an editor

From the checkout, run `npm run --silent editor:config`. Review the absolute paths and merge the resulting `servers.spyrm` entry into your editor's [VS Code MCP configuration](https://code.visualstudio.com/docs/copilot/customization/mcp-servers). For other clients use Node as the command and the absolute path to `integrations/mcp.mjs` as the only argument. Start it with the [stdio transport](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports). There is no public endpoint or API key.

1. Ask for `spyrm_models` to list local model IDs, licenses and labels.
2. Use `spyrm_route` with a returned `id` and a short `text`. Route `oos` to a human. A score describes one decision. Estimate accuracy on a separate set of labeled messages.
3. Use `spyrm_evidence` with `text` and `question` for matching paragraphs. Check the quotes against the original. Only include text you intend to share with your client.
4. `spyrm_repair_js` appears when a teacher is configured for the editor process. Pass `source` and `issue`. Cancel a pending request from the client if needed.

A client can forward selections or replies to a remote model. Inspect permissions before approving a tool request. The stdio process has no tool for shell commands, opening arbitrary paths or reading your lab history.
