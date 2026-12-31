"""Recompute exact matches for the two measured Spyrm Metal paths."""
# SPDX-License-Identifier: MIT
import json
from pathlib import Path
import sys

import cpu_check as cpu

HEADER = dict(format=1, engines={"spyrm": "0.28.0", "spyrm-torch": "0.28.0"},
              device="gpu", accelerator="mps", metal={"spyrm": "MLX", "spyrm-torch": "PyTorch"},
              baseModel=cpu.HEADER["baseModel"], baseSha256=cpu.BASE, seeds=cpu.b.SEEDS,
              date="2026-12-30")


def verify(doc):
    return cpu.verify(doc, HEADER)


if __name__ == "__main__":
    if len(sys.argv) == 1:
        evidence = cpu.read(cpu.ROOT / "public/gpu-check.json")
        print("Rescored", verify(evidence), "recorded Metal predictions.")
    elif len(sys.argv) == 2:
        evidence = cpu.collect(Path(sys.argv[1]), HEADER)
        verify(evidence)
        del evidence["date"]
        evidence["record"] = "local replay"
        print(json.dumps(evidence, indent=2, allow_nan=False))
    else:
        raise SystemExit("Usage: python3 -B scripts/gpu_check.py [METAL_RUN_DIRECTORY]")
