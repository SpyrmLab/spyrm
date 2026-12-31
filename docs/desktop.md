# Spyrm Desktop · preview

## Download 0.28.0

| Platform | Apple silicon or ARM64 | Intel or AMD x64 |
| --- | --- | --- |
| macOS | [Apple silicon ZIP](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-0.28.0-mac-arm64.zip) | [Intel ZIP](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-0.28.0-mac-x64.zip) |
| Windows | [ARM64 ZIP](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-0.28.0-win-arm64.zip) | [x64 ZIP](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-0.28.0-win-x64.zip) |
| Linux | [ARM64 tar.gz](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-0.28.0-linux-arm64.tar.gz) | [x64 tar.gz](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-0.28.0-linux-x64.tar.gz) |

[Offline trainer](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-offline.html) · [Reviewed source ZIP](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-source.zip) · [SHA-256 checksums](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/SHA256SUMS) · [Verification guide](releases.md#verify-a-file)

The packages include Node.js for the CPU lab. Add local models separately for document answers or adapter training. [Read the preview notes](https://github.com/SpyrmLab/spyrm/releases/tag/v0.28.0) before installing.

Choose the archive for your system and processor. Compare its SHA-256 digest with the release before opening it. Keep the entire extracted directory together. Use an account you control. No elevated privileges, wallet or cloud account are needed.

- **Mac** · Choose Apple silicon for M-series chips running macOS 13.5 or later. The Intel build targets macOS 14 or later. Extract the ZIP and open Spyrm.app. Quit from the Spyrm menu to stop the local process. This preview has an ad hoc signature for local integrity. It has no Developer ID signature or Apple notarization. If macOS blocks the app, use the offline HTML or build from source. Leave system protections enabled.
- **Windows** · Choose x64 for Intel or AMD and ARM64 for Windows on Arm. Extract the ZIP first and open `Spyrm.cmd`. For the CLI run `node.exe lab\cli.mjs datasets` in the extracted folder. The launcher is a readable command script. If application control blocks it, use the offline HTML.
- **Linux** · On a desktop using glibc, extract the tarball and run `./Spyrm` from the extracted directory. Use `./Spyrm cli datasets` to list example datasets.

On Windows and Linux the lab opens in your default browser. If needed, use the one-time address in the console. Keep it private. Press Ctrl+C in that console to quit. Closing a browser tab alone leaves the lab running. An expired link requires restarting the app. The console version also accepts `--no-open` when invoked with the bundled Node executable and `lab/desktop/start.mjs`.

## Your first run

The starter task trains a small text router on the CPU. Choose **Try model**, test a message, then inspect the held-out errors. Use **Echo + 5** to run the six roles on a manual trial. The app includes the interface and CPU engine. Large language models, Python, llama.cpp, MLX, automatic language lessons and the optional holder service are separate. Start with [the source guide](../README.md) for those. Runs on this computer stay separate from the visitor feed.

## Use Echo Library

Open **Library** to search documents without installing anything. Choose **Models** for optional, size-labeled downloads from Hugging Face. Spyrm Desktop verifies each complete file before making it available. You can pause a transfer, reopen the app and choose **Resume**. To remember the selected model, check the option in **Models**. A saved choice never submits a previous question.

The **weights** directory inside the lab data folder contains the catalog's full files, partial transfers and optional default identifier. Use **Delete download** to remove a model or **Remove** on a partial transfer. Your own imported GGUF stays where you selected it. Reopen it manually after closing the app. The desktop window runs model inference in a browser worker. Some web views or drivers lack WebGPU. Select CPU when necessary.

Use the [source lab](accelerators.md) to train text adapters with PyTorch or MLX. Install those dependencies separately. For guest sessions, use an [enabled visitor server](public-site.md#optional-guest-sessions). The private desktop port is never a guest endpoint.

## Local storage

| OS | Lab data |
| --- | --- |
| macOS | `~/Library/Application Support/Spyrm Desktop/Lab` |
| Windows | `%LOCALAPPDATA%\Spyrm\Lab` |
| Linux | `$XDG_DATA_HOME/spyrm/lab` or `~/.local/share/spyrm/lab` |

Stop the app before backing up this directory. Keep backups private. To upgrade, replace the application files after verifying a new release. To uninstall, remove the application folder. Your runs remain in the data directory. A separate command-line lab may use another workspace.

## Offline trainer

Download [spyrm-offline.html](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-offline.html) and open it in a current browser. Edit the example groups, choose CPU or WebGPU, train, test and save the JSON model or an HTML tool for later use. Neither file needs a server. Example edits live only in the tab. Model exports can contain learned vocabulary. Keep exports private when using sensitive examples.
