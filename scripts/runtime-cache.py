"""Fetch only the Node runtime archives pinned in desktop/runtime.json."""
# SPDX-License-Identifier: MIT
import hashlib
import json
import re
import sys
import tempfile
from pathlib import Path
from urllib.request import urlopen
from urllib.parse import urlparse

META = json.loads((Path(__file__).resolve().parents[1] / 'desktop/runtime.json').read_text())


def fetch(cache, name, expected):
    version = META['version']
    if not re.fullmatch(r'\d+\.\d+\.\d+', version) or not re.fullmatch(
        r'node-v' + re.escape(version) + r'-(?:(?:darwin|linux)-(?:x64|arm64)\.tar\.gz|win-(?:x64|arm64)\.zip)', name):
        raise ValueError('Unrecognized runtime')
    if not re.fullmatch(r'[a-f0-9]{64}', expected):
        raise ValueError('Missing runtime digest')
    dest = cache / name
    if dest.is_symlink():
        raise ValueError('Refusing a symlink')
    if dest.is_file():
        with dest.open('rb') as file:
            if hashlib.file_digest(file, 'sha256').hexdigest() != expected:
                raise ValueError('Wrong cached digest for ' + name)
        return
    address = 'https://nodejs.org/dist/v' + version + '/' + name
    with tempfile.TemporaryDirectory(dir=cache) as temp:
        archive = Path(temp) / name
        with urlopen(address, timeout=90) as response, archive.open('xb') as out:
            url = urlparse(response.url)
            if (url.scheme, url.hostname) != ('https', 'nodejs.org'):
                raise ValueError('Unrecognized runtime origin')
            digest = hashlib.sha256()
            for part in iter(lambda: response.read(1024 * 256), b''):
                if out.tell() + len(part) > 160 * 1024 * 1024:
                    raise ValueError('Unexpected archive size')
                digest.update(part)
                out.write(part)
            if digest.hexdigest() != expected:
                raise ValueError('Wrong runtime digest for ' + name)
        dest.hardlink_to(archive)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Usage: python3 scripts/runtime-cache.py CACHE')
    target = Path(sys.argv[1]).resolve()
    target.mkdir(mode=0o700, parents=True, exist_ok=True)
    for filename, sha in META['hashes'].items():
        fetch(target, filename, sha)
        print('Verified', filename)
