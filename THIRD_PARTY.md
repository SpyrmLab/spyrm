# Code, data and distribution notices

The [root MIT license](LICENSE) covers original Spyrm code, original project artwork, documentation and the original examples in `datasets/tools.json` and `datasets/inbox.json`. Keep the copyright and permission text with copies. Third-party components retain their own terms.

## What travels with the source

| Component | Origin and notice | What changed |
| --- | --- | --- |
| Local training lab | [MIT](engine/LICENSE) | Spyrm builds its CPU learner and portable classifier on this code. The export includes a license notice. |
| Three.js r184 | [Project](https://github.com/mrdoob/three.js/tree/r184) · [MIT](public/vendor/THREE-LICENSE.txt) | Bundled browser modules for the pool and the 3D viewer. |
| @wllama/wllama 4.1.0 and llama.cpp | [wllama](https://www.npmjs.com/package/@wllama/wllama/v/4.1.0) · [wrapper MIT](public/vendor/WLLAMA-LICENSE.txt) · [engine MIT](public/vendor/LLAMA-LICENSE.txt) | The distributed browser module and WebAssembly binary run GGUF models locally. |
| PDF.js 6.5.438 | [Distribution](https://www.npmjs.com/package/pdfjs-dist/v/6.5.438) · [Apache-2.0](public/vendor/PDFJS-LICENSE.txt) | Renamed the minified browser and worker modules for local text extraction. |
| @noble/hashes 2.0.1 | [Package](https://www.npmjs.com/package/@noble/hashes/v/2.0.1) · [MIT](public/vendor/NOBLE-LICENSE.txt) | Bundled SHA-256 for checking large model files in workers. |
| saxes 6.0.0 and xmlchars 2.2.0 | [saxes ISC](public/vendor/SAXES-LICENSE.txt) · [xmlchars MIT](public/vendor/XMLCHARS-LICENSE.txt) | Bundled parser for structured documents. |
| TASA Orbiter and Commit Mono | [Orbiter](public/fonts/OFL-TASA-Orbiter.txt) · [Commit Mono](public/fonts/OFL-Commit-Mono.txt) | Local WOFF2 interface fonts under the SIL Open Font License. |
| Regional Noto Sans | [SIL OFL](public/fonts/OFL-Noto-Sans-CJK.txt) · [Subsetting recipe](public/fonts/README.md) | Renamed, subset and converted for the Japanese, Korean and Simplified Chinese UI. |
| CLINC150 | Larson et al. (2019), [paper](https://aclanthology.org/D19-1131/) · [data](https://github.com/clinc/oos-eval/blob/master/data/data_full.json) · [CC BY 3.0](datasets/CLINC-LICENSE.txt) | [Travel desk](docs/training.md) filters the original splits to eight travel intents and retains out-of-scope validation and test cases. The [transfer fixture](docs/transfer-030.md) and [results viewer](public/results.html) also reproduce selected requests with prompt formatting and model replies. Preserve attribution with derived data and travel models. |
| Language detector | [Aya by Cohere Labs and its community](https://huggingface.co/datasets/CohereLabs/aya_dataset) · [Apache 2.0](datasets/AYA-LICENSE.txt) | The [derived profile](docs/editor-language.md) contains trigrams and weights. The source corpus is a separate download. |

## Export the notices

Run either command in a source checkout with Node.js 22 or later. Both work offline.

```sh
npm run --silent notices > spyrm-notices.txt
npm run --silent notices -- --json > spyrm-licenses.json
```

The text file collects this guide and every bundled license text in the source archive. The JSON index lists the component, SPDX license identifier, source path and SHA-256 of each notice. Keep the original files in place. The index covers those files only. For desktop distributions, keep the Node runtime notice too. Check separately installed dependencies, downloaded weights and any materials you import.

## Browser runtime inventory

The [integrity manifest](scripts/library-assets.json) records npm archive digests and SHA-256 for the delivered files and their notices. The [release check](scripts/release-check.mjs) verifies each of those files. The shipped wllama inputs are `esm/index.min.js` and `esm/wasm/wllama.wasm`. The PDF.js inputs are `build/pdf.min.mjs` and `build/pdf.worker.min.mjs`.

To reproduce the two smaller modules in a separate build directory, install the exact listed package versions. Use esbuild 0.28.2 with `--minify --bundle --format=esm --platform=browser --target=es2022`. For `hash.mjs`, use the entry `export { sha256 } from '@noble/hashes/sha2.js'`. For `xml.mjs`, use `import { SaxesParser } from 'saxes'; export { SaxesParser }`. The build tool itself is separate. Compare digests after bundling and keep the accompanying notices.

## By download

- **Source ZIP** contains the files in [the allowlist](scripts/package.mjs). It includes the notices above and saved evaluation evidence. Runtime directories, private workspaces, full model weights and installed packages are excluded.
- **Offline trainer** embeds the CPU and WebGPU classifier code, project art, interface fonts and applicable MIT and SIL OFL texts. Open the credit disclosure in the file. It trains on the examples displayed in the tab.
- **Desktop** adds a platform build of [Node.js 24.24.0](https://nodejs.org/en/blog/release/v24.24.0). Each archive carries the original runtime license and embedded dependency notices as `NODE-LICENSE.txt`, in the top directory or under `Spyrm.app/Contents/Resources`. [Runtime versions and hashes](desktop/runtime.json) identify the original archives. The platform browser, OS frameworks and full language models are separate.

### Browser demo and exported tools

The [hosted trainer](https://spyrmlab.github.io/spyrm/) runs the classifier on your device. Its [published branch](https://github.com/SpyrmLab/spyrm/tree/gh-pages) contains a single HTML document and a Pages configuration marker. Run `npm run offline` from the matching source revision to reproduce the HTML. The downloadable 0.28.0 release remains a separate snapshot.

New HTML routers carry both MIT copyright lines in the HTML source. When redistributing a router from the older 0.28.0 build, include the [project license](LICENSE) alongside it. Inspect the vocabulary and training sources before distributing a model. A vocabulary can contain words from private examples. Include the [CLINC150 credit](#what-travels-with-the-source) for Travel desk data and document any further changes.

## Optional components

[mDeBERTa SQuAD2](https://huggingface.co/timpal0l/mdeberta-v3-base-squad2/tree/08d6e89c7a6557f967db2e1021f7f640483400ed) is an optional download by timpal0l. The repository lists MIT. See its model card, the Microsoft [mDeBERTa base](https://huggingface.co/microsoft/mdeberta-v3-base) and the [pinned file list](scripts/span-models.json). The source and desktop archives exclude the model files. The [document test](docs/document-check.md) uses separate TyDi QA downloads and ships only hashes and evaluation flags.

The optional [GGUF catalog](docs/library.md#run-a-model) identifies the model repositories and exact revisions. Visit each source and its upstream model card before redistributing weights or adapters. The [document retrieval measurement](docs/retrieval.md) ships aggregate counts for a pinned TyDi QA validation split. Download that dataset separately under its original terms to reproduce the study.

The [language curriculum](docs/field-lab.md#source-material) lists the original sources, selection steps and terms for Dolly, MoMA, GSM8K, OpenAssistant, SQuAD, TyDi QA, HotpotQA and IFEval. The source contains preparation code, original test material, selected model responses and metrics. It does not ship those full corpora. Preserve applicable attribution and share-alike terms for any material you later distribute.

Review model cards and the licenses for [external language models](docs/mlx.md), data selected by [discovery](docs/discovery.md) and their derivative artifacts before sharing. A release of the source does not grant permissions for a user's imported examples. Optional holder service packages are pinned in [the isolated lockfile](pass/package-lock.json). Installing them is a separate step.

Benchmarks credit [Pythia](https://github.com/PythiaLearning/pythia) for the comparison engine. Pythia binaries, weights and source are not included in these packages.
