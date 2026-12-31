# Getting help

Start with the [desktop and offline guide](docs/desktop.md) or [source quick start](README.md#try-one-real-prediction).

| Symptom | Check first |
| --- | --- |
| The archive does not open | Match the OS and processor, extract the whole archive and compare its SHA-256 with a trusted release record. If platform protections block it, leave them enabled and use the offline trainer or source. |
| The lab is already open | Return to its window. On Linux or Windows the launcher stays active after the browser closes. Stop that launcher with Ctrl+C before starting another copy. |
| The launch link expired | Restart the desktop launcher. The first visit spends its one-time link. Never paste it into an issue. |
| My old runs disappeared | Compare [workspace locations](docs/desktop.md#local-storage). The desktop and source lab use different directories. Back up a stopped workspace before moving files. |
| The agents are idle | A manual CPU run ends after evaluation. The [autonomous schedule](docs/agents.md) and [language training](docs/field-lab.md) need local models. A visitor feed can also be disconnected. |
| A prediction is wrong | Repeat it with a synthetic example. Include the dataset, seed, training method, expected decision, actual decision and whether a human should review it. |

[Open an issue](https://github.com/SpyrmLab/spyrm/issues/new/choose) for reproducible problems with public examples. Include the displayed version, architecture, OS, browser or Node version and a short sequence of actions. Remove private paths, wallet messages and names. Use the [private reporting guide](SECURITY.md#reporting) for security or data exposure. Respect the [community guidelines](CODE_OF_CONDUCT.md).
