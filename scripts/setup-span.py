"""Install the optional extractive reader with a pinned, data-only download.
SPDX-License-Identifier: MIT
"""
import argparse
from hashlib import sha256
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen
from span_reader import PROFILES, profile_at


def install(folder, fetch=urlopen):
    spec = PROFILES['md']
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    if folder.is_symlink():
        raise ValueError('Use a private reader directory.')
    for name, (size, expected) in spec['pins'].items():
        dest = folder / name
        if dest.is_symlink():
            raise ValueError('A reader file is linked.')
        if dest.exists():
            if not dest.is_file() or dest.stat().st_size != size:
                raise ValueError('File already exists with another size. Use a new folder.')
            continue
        url = 'https://huggingface.co/{repo}/resolve/{revision}/'.format(**spec) + name
        print('Fetching', name, size, 'bytes', flush=True)
        total, h = 0, sha256()
        temp = None
        try:
            with fetch(url, timeout=120) as source, NamedTemporaryFile(dir=folder, delete=False) as f:
                temp = Path(f.name)
                if not source.geturl().startswith('https://'):
                    raise ValueError('Expected HTTPS.')
                while True:
                    chunk = source.read(min(2**20, size-total+1))
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > size:
                        raise ValueError('Oversize download.')
                    h.update(chunk)
                    f.write(chunk)
            if total != size or h.hexdigest() != expected:
                raise ValueError('Pinned file mismatch.')
            os.link(temp, dest)
        finally:
            if temp is not None:
                temp.unlink(missing_ok=True)
    profile_at(folder)
    print('Verified', spec['repo'], spec['revision'])


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--out', type=Path, default=Path('runtime/mdeberta'))
    cli.add_argument('--verify', action='store_true', help='Check files without network access.')
    args = cli.parse_args()
    os.umask(0o077)
    try:
        if args.verify:
            print('Verified', PROFILES[profile_at(args.out)]['repo'])
        else:
            install(args.out)
    except (ValueError,OSError) as error:
        raise SystemExit('Check the reader path, connection and pinned files. ' + type(error).__name__) from None
