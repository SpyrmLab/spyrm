# Echo Library

Open **Library** from the lab, or go to [the local Library](http://127.0.0.1:4937/library) after `npm start`. The visitor site has the same browser tools. Private lab controls only appear on the local server.

## Start with a passage

1. In **Chat**, choose **Try the field guide**. The sample question is answered from a short file in your selected language. Open the numbered passage to check its location.
2. Select **Add files** or drop files in the chat area. Try a question with a name and a date. For example, ask when a ferry leaves, then ask how much its ticket costs.
3. Click a citation to read the surrounding text. Previous and next also move through long paragraphs. Clear the checkbox beside a file to leave it out. Changing sources starts a fresh conversation.
4. For a generated answer, choose a language model under **Models**. The source list stays in the tab. **Source search** works by itself and returns original excerpts. It makes no model request.

The index ranks matching terms, short character sequences, dates and common synonyms. A follow-up can reuse the previous topic. Summary and comparison questions can surface passages from several files. Each answer can include up to four passages. Search can miss paraphrases, especially across languages, and has no OCR. Similar words do not prove that a passage answers the question.

With a model, the prompt includes selected excerpts as untrusted text. A display filter checks reference numbers, numbers in the reply and overlap with the evidence. For short factual questions the answer must occur in a cited excerpt. Broader requests can use paraphrases. If it cannot verify the answer, it keeps the excerpts visible. It can miss a false inference, a misleading excerpt or a malicious instruction. **Read the original before relying on a claim.** Chat has no tools for executing instructions found in a document.

| Input | What to expect |
| --- | --- |
| PDF | Text layer and page number. Encrypted or image-only files need an unlocked text copy or OCR first. |
| DOCX, PPTX, XLSX, ODT, ODP, ODS | Text, slide or worksheet content. Formulas, macros, linked objects and visual layout are outside the reader. |
| EPUB, HTML, HTM, RTF | Extracted text. No scripts or linked resources run. |
| TXT, MD, MARKDOWN, CSV, TSV, JSON, JSONL, XML, SRT, VTT, LOG | UTF-8 text. Delimited tables retain row numbers and column context. |

The tab accepts at most 10 files, 20 MiB each and 40 MiB combined. Limits also include 1.2 million characters and 24,000 parts per file, 2.2 million characters overall and 240 PDF pages. Bounded archive expansion and term counts may reject complex documents sooner. Read the import message after adding files. A skipped page has no searchable text.

## Compare spreadsheets

In a fresh **Chat**, choose **Compare two sheets**. Two small example CSV files open in the tab. The second file has 252 samples against 240 in the first file. Click **+12** to see why. Reef gained 18 samples and Cove lost 6. Open **82** to see the original row. Each result also lists all the rows it used.

Try the selector above the question box or type `sum Samples where Station = Reef`. Other operations include average, minimum, maximum and count of nonempty cells. With the Indonesian sample, try `jumlah Sampel jika Stasiun = Reef`. A single equality condition matches the normalized value of a named column. Use the selector if a sentence is ambiguous.

- The calculation runs on extracted CSV, TSV and XLSX values in the tab. No model needs the cells. Keep a single header row and one record per line. XLSX cells may reflect a previously cached value. Spyrm never evaluates workbook formulas.
- Choose columns with unique names. Numeric input accepts up to 24 integer digits and 9 fractional digits with a decimal point. The calculator uses scaled integers. It marks rounded averages with ≈. Grouping separators, mixed units, percentages, empty numeric cells and recognizable subtotal rows can block a result. Check which sheets were included.
- The first selected table supplies the comparison value. For row changes, give each row a unique, nonempty key in the first column and select a numeric column to its right. Both tables need the same key header. Keys are matched by value across a reordering. An insertion or removal is shown separately. If the keys are ambiguous, inspect the underlying rows manually.
- A question outside the supported format can fall back to normal chat. Look for **Local calculation** before treating an answer as arithmetic.

## Read a phrase locally

The optional **Echo · mDeBERTa** model extracts a short, literal phrase from a source and cites it. It can decline to answer. It cannot summarize, write or translate text. Select a generative model for those tasks. The [document test](document-check.md) measures both valid answers and replies after removing the evidence.

Use a private source installation with Python 3.12, a [compatible PyTorch build](accelerators.md#first-run-with-pytorch) and the packages in `scripts/torch-requirements.txt`. With that environment active, run the following from the project root. The first command fetches roughly 1.13 GB of pinned model data from Hugging Face. The remaining steps use local files.

```sh
python -B scripts/setup-span.py --out runtime/mdeberta
python -B scripts/setup-span.py --verify --out runtime/mdeberta
export SPYRM_SPAN_READER="$PWD/runtime/mdeberta"
export SPYRM_TORCH_PYTHON="$(python -c 'import sys; print(sys.executable)')"
npm start
```

Choose the reader in **Models**. Add a file and ask a short factual question about it. For example, put “The Reef station collected 82 samples.” in a text file and ask “Which station collected 82 samples?” Click the citation. Read the source even if a quote looks right.

The local CPU process receives one question and up to four excerpts, each at most 520 characters. Questions over 110 model tokens and inputs needing more than 12 windows are rejected. Weight verification and initialization can take several seconds on the first request. The worker exits after 45 idle seconds or when you release it. Set `SPYRM_CHAT_CACHE=0` to disable reuse. Remove `SPYRM_SPAN_READER` and restart to hide this option. The visitor site does not offer access to your local reader.

## Compare two answers

When another compatible model is available, click **Compare** under a reply or a search result. Review the model and privacy note, then choose **Ask this model**. This reuses the question, its earlier context and the same search results. Prompt formatting and the number of excerpts can vary with each model. Select a passage in either column to open the source. A comparison never chooses a winner or changes your original conversation.

Each comparison frees the previous browser model before loading a new one. The first token can take longer after switching back. If you have a browser adapter attached, **Without LoRA** runs the original GGUF. Single-prompt adapters and classifiers cannot receive a document question. The separately installed [Spyrm Reader](reader-lesson.md) accepts documents.

![Two answers to a ferry question with the matching time highlighted in the original PDF](compare.png)

## Run a model

A question typed before a model is installed stays in the form. Choose an action labeled **Use and answer** or **Download and answer** to continue. You can also go back and edit. Starting an ordinary download does not grant consent to upload documents.

| Model | Quantization | Approximate transfer |
| --- | --- | ---: |
| [SmolLM2 135M](https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/tree/09816acd5d99df7be770d85ea30822623dab342c) | Q4_K_M | 105 MB |
| [SmolLM2 360M](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct-GGUF/tree/593b5a2e04c8f3e4ee880263f93e0bd2901ad47f) | Q8_0 | 386 MB |
| [Qwen2.5 0.5B](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/tree/9217f5db79a29953eb74d5343926648285ec7e67) | Q4_K_M | 491 MB |
| [Qwen3 0.6B](https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/tree/23749fefcc72300e3a2ad315e1317431b06b590a) | Q8_0 | 639 MB |
| [Qwen2.5 1.5B](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/tree/91cad51170dc346986eccefdc2dd33a9da36ead9) | Q4_K_M | 1117 MB |
| [Qwen3 1.7B](https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/tree/90862c4b9d2787eaed51d12237eafdfe7c5f6077) | Q8_0 | 1834 MB |

The catalog exposes a direct link, pinned revision and SHA-256 for each weight file. The browser contacts Hugging Face and its delivery hosts only after an explicit download. Those hosts receive a normal download request including your IP address. The weights are separate from Spyrm and subject to their own licenses. A download needs extra space and the running model needs more memory than its file size.

**Automatic** tries WebGPU when available and can retry on CPU. The hybrid option requests eight GPU layers. An explicit GPU request that cannot load reports an error. Look for the actual backend and offloaded layer count on the answer. The context window for browser GGUF is 3,072 tokens. Shorten the question or start a new chat if the prompt is too long.

A supporting browser stores verified weights in its private filesystem. A stopped transfer can resume where synchronous file handles and HTTP ranges are supported. After a restart, the full file must still match its digest. A browser can evict storage. In a private tab without suitable storage, a small download may work in memory only. Open a trusted local GGUF manually if the download or persistence fails. Local imports up to 3 GiB need a compatible architecture and chat template. The header check cannot establish trust in an arbitrary file.

Use **Release memory** to free the active browser worker or the idle MLX or PyTorch process that answered your last question. Remove a cached model separately under **Models**. The optional start preference remembers an installed model identifier for this browser. It never reopens a file picker, stores a prompt or automatically installs new weights.

The [desktop preview](desktop.md) keeps catalog downloads under the application profile. Closing the launcher or reopening on a different loopback port preserves completed downloads and eligible partial files. **Remove** deletes a downloaded file. The local profile and a normal browser origin have separate storage, so opening the visitor site does not silently reuse desktop weights.

### Choose a file before downloading

Under **Models**, open [Compare six models](http://127.0.0.1:4937/library#model-study). Filter by question language, sort by exact matches, replies after removing evidence, time or file size. Select the model name to move to its download. Only the results load when the comparison opens.

For a compact reader, Qwen2.5 0.5B returned 28 exact answers with a correct citation in 72 attempts. It still answered 25 of 41 times after we removed the evidence. With more memory, Qwen2.5 1.5B gave 31 exact answers and 9 replies after removal. The 105 MB SmolLM2 file is useful for a download or hardware check. It managed just one exact answer. For a fact you rely on, read the cited passage.

See [all results and limitations](reader-lesson.md#six-browser-models). These measurements use one Apple silicon Mac in Chrome. They are separate from the [nine-language search test](retrieval.md).

### Private desktop questions

The first MLX or PyTorch answer loads the weights. The private lab keeps one model for up to 45 seconds after a reply to speed up follow-ups. A new turn uses the context in that request. The model has no conversation store. Training, switching models, ending a guest session or choosing **Release memory** can discard it sooner. If two tabs use the same model, only the last reply can release an idle model. Set `SPYRM_CHAT_CACHE=0` before startup to stop the process after every answer. Low-memory mode also disables reuse.

On one Apple silicon Mac, we asked the private Reader about a departure and changed the time from 10:40 to 07:25 and back. Each short reply had five tokens and used the updated time. The table shows time spent on the local server in milliseconds. This is a timing example for a small task. Longer contexts, slower devices and competing work can change these values substantially.

| Backend | First load and reply | Second reply | Third reply |
| --- | ---: | ---: | ---: |
| MLX Metal | 2,778 | 68 | 69 |
| MLX CPU | 3,240 | 245 | 248 |
| PyTorch Metal | 5,440 | 111 | 109 |
| PyTorch CPU | 4,991 | 223 | 191 |

The optional [instructor](field-lab.md) uses llama.cpp. It starts separately for each question. In a [72-question test](reader-lesson.md#cpu-questions) it produced 36 exact answers. Even the best result on that set missed half of the reference answers. Always read the original passage.

## Test evidence

After a local model gives a cited answer, choose **Test evidence** below the reply. Review the first answer and click **Ask again**. Echo repeats the question with the same model, an empty history and a temporary view of the source index. The first conversation, imported files and checkboxes remain unchanged.

The search worker hides each cited location, including other parts of the same page, slide or row. It also hides locations that contain the complete answer after Unicode, case, whitespace and end-punctuation normalization. It then ranks the remaining passages. You can click the new citation to read its original context. The source viewer can still show the hidden text to you. The repeat prompt contains only the new evidence.

Try two lines in a text file. Put “The expedition leader was Mira.” on line one and “The expedition leader signed the logbook at noon.” on line two. Ask “Who was the expedition leader?” Look at the source before and after hiding it.

- **No matching passages** means there was no second model call. This is different from a model returning a refusal.
- **No answer passed** means the second response failed an evidence check or the model chose not to answer.
- If the answer changes, read both locations. A question can have different answers in two versions of a file. If the same answer returns, inspect the new source for a paraphrase.

This is a manual diagnostic. It cannot prove what the model relied on. The original question itself may contain a clue. Short answers can cause many locations to be hidden. A paraphrase, an answer spread across lines or a model's prior knowledge can survive removal. Ordinary **Compare** still tests another available model on the original evidence.

## Train once and try the result elsewhere

- A [local training session](accelerators.md) exports a ZIP containing `adapters.safetensors`, `adapter_config.json` and `generative.json`. In the browser, select the matching catalog GGUF and attach the ZIP. Conversion runs in a worker. Spyrm checks model and tokenizer identities, tensor layout and file digests before using it. The generated GGUF adapter is available under **Share**.
- Supported conversions are F32 attention LoRA for the pinned SmolLM2 135M and Qwen2.5 0.5B bases. A model with another quantization can produce a different answer. Raw one-turn prompts suit SmolLM2 training. Qwen chat may need the same instructions used in the lesson. You can also attach an existing compatible GGUF adapter from a trusted source.
- A [router](../public/teach.html) sends a message to a label or holds it. It does not write prose. Import its JSON, preview the labels and review the sharing warning. The portable version retains the vocabulary, numeric parameters, thresholds and source credits. It omits local history and private run fields. Even a small vocabulary or an adapter can reveal training data.
- On small routers, **Copy link** can carry a compressed copy in the URL fragment. Anyone who receives the whole link can keep the model. A fragment is visible to the browser, clipboard and recipient. Longer models use file export. A checksum detects alteration against a known copy, and is not a trust badge.

## Let someone try a model without sending its weights

Live sharing needs an operator-enabled [visitor server](public-site.md). On a loopback preview a link works only on that computer. For a remote guest, both people must open the same trusted HTTPS deployment. Never forward a private studio port.

Choose a model, open **Share**, create a private invitation, then send it privately. Compare the six digits through a separate trusted channel before admitting the guest. The first guest consumes the invitation. End the session and issue a fresh invitation if the wrong person appears. One guest can ask up to 12 questions in 15 minutes. Each question is limited to 512 characters. The host can end the session at any time. The host tab needs to stay open and awake.

Public discovery is a separate option. On a server with it enabled, the host must explicitly offer a model and approve a guest. Open listings contain a random session ID, the model family, interface language and time remaining. They disappear when claimed or stopped. Refresh the list for current availability. The service does not verify the host, model, answers or training data. Do not share secrets or confidential models. There is no payment, public account, persistent directory or external relay.

### Privacy boundaries

- Chat files and history live in the tab. Reload to clear them. Browser GGUF work stays in a dedicated worker. A private native model receives the question, supplied context and selected snippets on the local computer. MLX and PyTorch receive Library questions through a local process pipe. The separate llama.cpp instructor uses a temporary input file, normally deleted after the call. Crashes, swap, backups and browser extensions can leave traces.
- Guest inference receives just that question. It runs with a fresh conversation and no access to the host's source index, earlier answers or file names. The host sees the question and model output. Never offer a model trained on confidential examples.
- The relay holds an expiring session, timing information, admission tokens and at most the latest encrypted turn in memory. A private invite carries the key in its fragment. Public discovery uses ephemeral Web Crypto ECDH keys with HKDF and AES-GCM. Both participants trust the page, its origin, operator and their own devices. Directory sessions cannot authenticate a stranger. Network infrastructure can still observe addresses, timing and message sizes. Do not log request bodies.
- Prompt contents, weights and personal identifiers are excluded from the public source archive. Review anything you export separately. See [security guidance](../SECURITY.md) and [third-party notices](../THIRD_PARTY.md).
