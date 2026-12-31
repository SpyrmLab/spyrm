#!/usr/bin/env python3
"""Opt-in Spyrm MLX runtime. Standard library only for this bootstrap."""
# SPDX-License-Identifier: MIT
import argparse
import hashlib
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent.parent
PINS = ROOT / "scripts" / "mlx-requirements.txt"
RUNTIME = ROOT / "runtime"
ENV = RUNTIME / "venv"
PYTHON = ENV / "bin" / "python"
BASE = RUNTIME / "smollm"
REPO = "HuggingFaceTB/SmolLM2-135M-Instruct"
REV = "12fd25f77366fa6b3b4b768ec3050bf629380bac"
FILES = {
    "config.json": (861, "8eb740e8bbe4cff95ea7b4588d17a2432deb16e8075bc5828ff7ba9be94d982a"),
    "generation_config.json": (132, "87b916edaaab66b3899b9d0dd0752727dff6666686da0504d89ae0a6e055a013"),
    "merges.txt": (466391, "0b54e8aa4e53d5383e2e4bc635a56b43f9647f7b13832d5d9ecd8f82dac4f510"),
    "model.safetensors": (269060552, "5af571cbf074e6d21a03528d2330792e532ca608f24ac70a143f6b369968ab8c"),
    "special_tokens_map.json": (655, "2b7379f3ae813529281a5c602bc5a11c1d4e0a99107aaa597fe936c1e813ca52"),
    "tokenizer.json": (2104556, "9ca9acddb6525a194ec8ac7a87f24fbba7232a9a15ffa1af0c1224fcd888e47c"),
    "tokenizer_config.json": (3764, "4ec77d44f62efeb38d7e044a1db318f6a939438425312dfa333b8382dbad98df"),
    "vocab.json": (800662, "82b84012e3add4d01d12ba14442026e49b8cbbaead1f79ecf3d919784f82dc79"),
}


def verify_file(path):
    length, digest = FILES[path.name]
    if not path.is_file() or path.is_symlink() or path.stat().st_size != length:
        raise ValueError(f"Expected a regular {length}-byte file named {path.name}.")
    state = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            state.update(block)
    if state.hexdigest() != digest:
        raise ValueError(f"SHA-256 mismatch for {path.name}. Existing files are never replaced.")


def fetch(path):
    length, digest = FILES[path.name]
    print(f"Downloading {path.name} ({length:,} bytes)", flush=True)
    url = f"https://huggingface.co/{REPO}/resolve/{REV}/{path.name}"
    with NamedTemporaryFile(dir=path.parent, prefix=".download-") as tmp:
        state = hashlib.sha256()
        with urlopen(url, timeout=90) as stream:
            if not stream.geturl().startswith("https://"):
                raise ValueError("Download must finish over HTTPS.")
            for block in iter(lambda: stream.read(1024 * 1024), b""):
                if tmp.tell() + len(block) > length:
                    raise ValueError(f"Unexpected download size for {path.name}.")
                tmp.write(block)
                state.update(block)
        if tmp.tell() != length or state.hexdigest() != digest:
            raise ValueError(f"Unexpected content for {path.name}. Nothing saved.")
        tmp.flush()
        # Publish only a complete, verified file. A concurrent install cannot overwrite it.
        os.link(tmp.name, path)


def install():
    linux = platform.system() == "Linux" and platform.machine() == "x86_64"
    if not linux and (platform.system(), platform.machine()) != ("Darwin", "arm64"):
        raise ValueError("Use a native Apple Silicon Mac or Linux x86-64 for MLX.")
    if linux and (sys.version_info[:2] != (3, 12) or os.geteuid() == 0):
        raise ValueError("For Linux, run with a non-root Python 3.12 installation.")
    uv = shutil.which("uv")
    if not linux and not uv:
        raise ValueError("Install uv first. See docs/mlx.md.")
    for directory in (RUNTIME, ENV, BASE):
        if directory.is_symlink():
            raise ValueError("Use the project's local runtime directories without symlinks.")
    RUNTIME.mkdir(mode=0o700, exist_ok=True)
    BASE.mkdir(mode=0o700, exist_ok=True)
    # Avoid writing into an unrelated environment and never clear an existing one.
    if not ENV.exists():
        if linux:
            subprocess.run([sys.executable, "-I", "-m", "venv", "--without-pip", ENV], check=True)
        else:
            subprocess.run([uv, "venv", "--no-project", "--python", "3.12.13", ENV], check=True)
    if not (ENV / "pyvenv.cfg").is_file() or not PYTHON.is_file():
        raise ValueError("Expected a virtual environment in runtime/venv.")
    subprocess.run([PYTHON, "-I", "-B", "-c",
                    "import sys\nif sys.version_info[:2] != (3,12) or sys.prefix == sys.base_prefix: "
                    "raise SystemExit('Expected a virtual environment running Python 3.12.')"], check=True)
    installer = ([sys.executable, "-I", "-m", "pip", "--python", PYTHON, "install", "--no-cache-dir"]
                 if linux else [uv, "pip", "install", "--python", PYTHON])
    subprocess.run([*installer, "--only-binary", ":all:", "-r", PINS], check=True)
    for name in FILES:
        path = BASE / name
        if not path.exists() and not path.is_symlink():
            fetch(path)
        else:
            verify_file(path)


def verify(python, base):
    if not python.is_file():
        raise ValueError("Missing Python environment. Install first or set SPYRM_PYTHON.")
    check = """
import importlib.metadata as md
import pathlib, platform, sys
if sys.version_info[:2] != (3,12):
    raise SystemExit("Expected Python 3.12.")
for line in pathlib.Path(sys.argv[1]).read_text().splitlines():
    if line and not line.startswith("#"):
        spec, _, marker = line.partition(";")
        if marker and marker.strip() != 'platform_system == "' + platform.system() + '"':
            continue
        name, pin = spec.split("==")
        try:
            actual = md.version(name)
        except md.PackageNotFoundError:
            raise SystemExit(f"Missing {name}.")
        if actual != pin:
            raise SystemExit(f"Expected {name} {pin}, found {actual}.")
"""
    subprocess.run([python, "-I", "-B", "-c", check, PINS], check=True)
    for name in FILES:
        verify_file(base / name)
    print(f"Verified the Python package versions and all {len(FILES)} files for {REPO} at {REV}.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--install", action="store_true", help="Install a project environment and download a pinned public model.")
    group.add_argument("--verify", action="store_true", help="Check package versions and model hashes offline.")
    args = parser.parse_args()
    if args.install:
        install()
        verify(PYTHON, BASE)
        print("Start the lab from the project root with")
        print('SPYRM_PYTHON="$PWD/runtime/venv/bin/python" SPYRM_BASE="$PWD/runtime/smollm" npm start')
    else:
        verify(Path(os.getenv("SPYRM_PYTHON") or PYTHON), Path(os.getenv("SPYRM_BASE") or BASE))


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError:
        sys.exit("Setup command failed. Check the message above and see docs/mlx.md.")
    except (OSError, ValueError) as exc:
        sys.exit(f"Setup failed. {exc}")
