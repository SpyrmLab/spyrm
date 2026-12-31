# Build and check a release

[Choose a download](desktop.md) · [What changed](../CHANGELOG.md) · [License inventory](../THIRD_PARTY.md)

## Choose a file

| File | Purpose |
| --- | --- |
| `spyrm-offline.html` | Open directly in a browser. The classifier runs in a local worker. |
| `spyrm-<version>-mac-<arch>.zip` | macOS preview. Extract Spyrm.app. |
| `spyrm-<version>-win-<arch>.zip` | Windows preview. Extract the whole directory. Open Spyrm.cmd. |
| `spyrm-<version>-linux-<arch>.tar.gz` | Linux desktop preview with glibc. Extract the directory and run ./Spyrm. |
| `spyrm-source.zip` | Reviewed source, data examples, tests, guides and notices. |
| `SHA256SUMS` · `downloads.json` | Hashes for the files above and a machine-readable index. |

The architecture is `arm64` or `x64`. See [preview limits](desktop.md) for OS requirements. Installed applications and prepared files are distributed separately from the source tree.

## Verify a file

Get the expected hash through a trusted release channel. In the folder with your downloads, run one command for your system. Replace the example file name with your download. Check every digit before opening it.

```sh
# macOS
shasum -a 256 spyrm-offline.html
# Linux
sha256sum spyrm-offline.html
```

```powershell
Get-FileHash -Algorithm SHA256 .\spyrm-offline.html
```

A matching checksum detects a changed download relative to that record. A checksum on the same server cannot establish who published it. The preview has no publisher signature. If verification or platform protections fail, stop and use a trusted source build.

## Build the portable trainer and source

Use a clean checkout, Node.js 22 or 24, Python 3.11+ and Info-ZIP with `zip` and `unzip`. The source ZIP uses normalized timestamps and permissions. Use the same Info-ZIP implementation when comparing builds byte for byte.

```sh
npm run doctor
npm test
python3 -B -m unittest discover -s tests -p 'test_*.py'
npm run offline
npm run pack:source
npm run release:check
```

The check compares the archive against the allowlist and current file contents, validates local documentation links and notices, and rebuilds the offline HTML. It runs without GitHub credentials. Inspect test skips. Run integration tests where binding to loopback is allowed. Test a second clean extraction, including the [optional package tests](../CONTRIBUTING.md).

## Build desktop packages

1. Use a clean folder outside the repository for the runtime cache. Download the archives in [runtime.json](../desktop/runtime.json) and `SHASUMS256.txt.asc` from the [pinned Node distribution](https://nodejs.org/dist/v24.24.0/). Check the signature against trusted [Node release keys](https://github.com/nodejs/node#release-keys) and compare every digest to the pins. Never change a pin just to make a failing build pass.
2. Run `python3 -B scripts/desktop.py /path/to/cache out/release` with a new output directory. On macOS, Xcode command line tools build both native controllers. Other build hosts omit macOS. For a single package, append a target such as `linux-x64`. This step performs no network requests.
3. Run `npm run release:check -- out/release` and `python3 -B scripts/verify-desktop.py out/release /path/to/cache`. Check the runtime, source ZIP, notices, executable permissions, path structure, SHA-256, architecture and file count. Do this again after any signing or repackaging. A local ad hoc signature does not establish publisher identity.
4. Test on each supported host before removing a preview label. Verify startup and shutdown, a CPU trial, save and reopen, workspace separation, import, export and checksums. On a Mac use `Spyrm.app/Contents/MacOS/Spyrm --launch-check` to exercise the native view with disposable data. On Windows or Linux, run the bundled Node executable with `lab/desktop/start.mjs --check` from the extracted folder.
5. Build the [visitor site](public-site.md) from the same tree. Supply an immutable read-only release directory through `SPYRM_DOWNLOADS`. Verify all file sizes, digests and range responses over the actual serving path. Keep private source checkouts, feeds, admin tools and model directories separate.

## Check the host matrix

The manual **Desktop rehearsal** workflow builds and verifies all six archives on one Mac. Each native job checks the same short-lived Actions artifact, starts the packaged runtime and completes a CPU training cycle. The workflow cannot create a public release.

The default builder is `macos-15-intel`. The `apple_silicon` and `intel` inputs independently select the two native Mac checks. They default to macOS 15. All three choices use [standard GitHub-hosted runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners). Every run still requires both architectures on macOS, Linux and Windows.

If GitHub cannot allocate a machine, that job has no test result. Start a new run on the same revision and select an alternate image for the affected job, such as `macos-26` for Apple silicon or `macos-26-intel` for Intel. Record the actual OS and build digest for each result. A pass on macOS 15 leaves macOS 26 untested. Keep any independent native rerun separate and record its exact build digest.

The source lab and standalone browser trainer can ship independently. Desktop packages keep their preview label until the [desktop milestones](roadmap.md#desktop-preview-milestones) are met, including manual GUI, browser handoff and platform protection checks. Keep distinct results for each host.

## Publish deliberately

Review the license inventory, privacy boundaries and results. Match the release version to the reviewed commit and tag. Rebuild the candidate whenever any included file changes. Attach only the verified deliverables, index and checksums to a draft. Confirm its public links, contributor attribution and access before making it visible. These build scripts and checks have no publish step. Document failures and mark any untested platform. To roll back a visitor build, restore the previous matched website and download directory together.
