# Spyrm CLI

Run from the project root with Node.js 22 or newer. The CLI uses the local [CPU training engine](training.md). It has no install step, model download or network requirement.

```sh
node cli.mjs help
node cli.mjs datasets
node cli.mjs train tools --out runs/example --progress
node cli.mjs predict runs/example 'Is the service down for everyone?'
node cli.mjs report runs/example
```

Each command prints JSON to standard output, except help. With `--progress`, training writes one validation event per epoch to standard error. Omitting `--out` from training computes a report in memory and writes no files. The defaults are `--mode Auto --seed 42 --epochs 8`. Choose `Words`, `Pieces` or `Mixed` to run one feature strategy, 1–40 epochs, and a nonnegative 32-bit seed.

## Import your own examples

Use a CSV, TSV, JSON or JSONL file as described in the [data guide](training.md). A dash reads standard input, useful for keeping private messages out of shell history.

```sh
node cli.mjs train ./messages.csv --mode Mixed --out runs/private
node cli.mjs train - --epochs 3 < ./messages.jsonl
node cli.mjs predict runs/private - < ./one-message.txt
```

## Teach and compare

The example directory starts at version 0. The following correction should turn a review into a status suggestion on the default tools run.

```sh
node cli.mjs predict runs/example 'What is the current uptime?'
node cli.mjs correct runs/example 'What is the current uptime?' status
node cli.mjs predict runs/example 'What is the current uptime?'
node cli.mjs predict runs/example 'What is the current uptime?' --version 0
node cli.mjs report runs/example --version 0
```

Only accepted edits add a version. A rejected correction returns `accepted: false` and leaves the current model intact. Training and operational errors exit with a nonzero code. Use `--details` with `report` or `correct` only in a private environment. It prints individual test or validation examples. Both commands omit message text by default.

## Export or restore a previous version

```sh
node cli.mjs export runs/example --out runs/router.html
node cli.mjs export runs/example --out runs/model.json
node cli.mjs export runs/example --version 0 --out runs/original.html
```

The export format defaults to HTML, or JSON for a path ending in `.json`. Pass `--format html` or `--format json` to choose explicitly. Model files contain vocabulary and may expose sensitive information. Preserve [dataset attribution](training.md) when distributing a travel model.

A saved run contains `source.json` with example text and per-version model and report files. Local CLI runs are separate from the website’s storage. Keep them in a private directory like the ignored `runs/` above, outside any publicly served or archived source directories. Directories and files are requested with owner-only permissions on POSIX systems. Only open your own trusted runs. The CLI refuses to overwrite existing directories or exports.
