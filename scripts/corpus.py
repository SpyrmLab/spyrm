"""Audit cross-source split boundaries offline. SPDX-License-Identifier: MIT"""
import json
import re
import unicodedata


def normalize(text):
    text = unicodedata.normalize("NFKC", text).casefold()
    return " ".join(re.findall(r"[^\W_]+", text))


def audit(splits):
    """Reject reused questions even if a different source ID or wrapper hides them.

    Pairing two instructions on one artwork is allowed within a split.
    Repeating an evaluation for a different model is not a new example.
    """
    owners = {}
    used = set()

    def unique(group, key):
        if not key or (group, key) in used:
            raise ValueError("Missing or duplicate " + group)
        used.add((group, key))

    def boundary(group, value, role):
        if not value or owners.setdefault((group, value), role) != role:
            raise ValueError("Overlap across splits in " + group)

    for role, rows in splits.items():
        for row in rows:
            identifier = str(row["key"])
            unique("source ID", identifier)
            prompt = row.get("question") or row["prompt"]
            unique("prompt", normalize(prompt))
            stem = prompt
            if row.get("mode") in ("span", "abstain"):
                _, passage, stem = prompt.split("\n\n")
                if row["mode"] == "abstain":
                    if row["answer"] != "∅" or not passage.strip() or "∅" in passage:
                        raise ValueError("Expected a withheld answer")
                elif not row["answer"].strip() or row["answer"] not in passage:
                    raise ValueError("Answer is not a source excerpt")
                # HotpotQA places each supporting document on its own line.
                for source in (passage.splitlines() if identifier.startswith("hotpot-") else [passage]):
                    boundary("article", normalize(source), role)
            unique("question", normalize(stem))
            if identifier.startswith("moma-"):
                boundary("artwork", identifier.rsplit("-", 1)[0], role)
            if identifier.startswith("dolly-"):
                boundary("Dolly source", identifier.split("-")[-1], role)
    return {k: len(v) for k, v in splits.items()}


def load_splits(root):
    """Run after byte verification of all training and benchmark files."""
    def read(name):
        return json.loads((root / (name + ".json")).read_bytes())

    def rows(groups):
        return [item for group in groups.values() for item in group]

    splits = {"train": [], "validation": [], "review": []}
    first = []
    for live, complete in [("practice", "lessons"), ("dialogue", "dialogue-tests"), ("lists", "list-tests")]:
        full = read(complete)
        for task, data in read(live)["lessons"].items():
            for role in ["train", "validation", "review"]:
                if data[role] != full["lessons"][task][role]:
                    raise ValueError("Training pack differs from the benchmark")
                splits[role].extend(data[role])
            tests = full["lessons"][task]["test"]
            if task == "lists":
                splits["lists"] = tests
            else:
                first.extend(tests)
    first.extend(read("lessons")["external"])
    extra = read("member-lessons")
    bridge = read("bridge-lessons")
    splits["train"].extend(rows(read("library")["train"]) + extra["writing"] +
                           rows(extra["languages"]) + rows(extra["reading"]))
    for role in ["train", "validation", "review"]:
        if role != "train":
            splits[role].extend(rows(extra[role]))
        splits[role].extend(bridge[role])
    # Older workspaces may still have only the first course. Check the
    # optional extension before using any of its examples in the audit.
    workshop = root/'workshop.json'
    if workshop.exists():
        import hashlib
        from workshop import WORKSHOP
        packet = workshop.read_bytes()
        if workshop.is_symlink() or (len(packet), hashlib.sha256(packet).hexdigest()) != WORKSHOP:
            raise ValueError("Check the pinned workshop file.")
        splits['train'].extend(rows(json.loads(packet)))
    more = read("member-tests")
    splits.update(field=first, transfer=rows(read("transfer")["test"]),
                  passages=rows(more["reading"]) + read("bridge-tests")["test"],
                  longer=more["writing"])
    return splits


def check_pack(root):
    counts = audit(load_splits(root))
    expected = 2326 if (root/'workshop.json').exists() else 2110
    if counts != dict(train=expected, validation=144, review=112, field=176, transfer=248,
                      lists=32, passages=128, longer=8):
        raise ValueError("Unexpected corpus split sizes")
    return counts
