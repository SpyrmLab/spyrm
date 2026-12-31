"""Check desktop payloads in place. Never extract or execute archive entries."""
# SPDX-License-Identifier: MIT
import hashlib
import json
import plistlib
import re
import stat
import struct
import sys
import tarfile
import zipfile
from pathlib import Path

from desktop import NODE, VERSION, TARGETS, checksum, start_guide


def need(ok, reason):
    if not ok:
        raise ValueError(reason)


def entries(archive):
    if isinstance(archive, zipfile.ZipFile):
        for info in archive.infolist():
            mode = info.external_attr >> 16
            need(stat.S_ISREG(mode), 'Zip entry must be a regular file')
            yield info.filename, mode, info.file_size, lambda: archive.open(info)
    else:
        for info in archive:
            need(info.isreg() and info.uid == info.gid == 0 and not info.uname and not info.gname,
                 'Tar entry must be a regular file with neutral ownership')
            yield info.name, info.mode, info.size, lambda: archive.extractfile(info)


def identity(data):
    return len(data), hashlib.sha256(data).digest()


def native(data, target):
    arm = target.endswith('-arm64')
    if target.startswith('mac-'):
        need(data[:4] == b'\xcf\xfa\xed\xfe' and
             int.from_bytes(data[4:8], 'little') == (0x100000c if arm else 0x1000007), 'Unexpected Mach-O architecture')
    elif target.startswith('linux-'):
        need(data[:6] == b'\x7fELF\x02\x01' and
             int.from_bytes(data[18:20], 'little') == (183 if arm else 62), 'Unexpected ELF architecture')
    else:
        offset = int.from_bytes(data[60:64], 'little')
        need(data[:2] == b'MZ' and data[offset:offset+4] == b'PE\0\0' and
             int.from_bytes(data[offset+4:offset+6], 'little') == (0xaa64 if arm else 0x8664), 'Unexpected PE architecture')


def reference(cache, target):
    win = target.startswith('win-')
    base = 'node-v' + NODE['version'] + '-' + target.replace('mac-', 'darwin-')
    archive = cache / (base + ('.zip' if win else '.tar.gz'))
    need(archive.is_file() and not archive.is_symlink() and checksum(archive) == NODE['hashes'][archive.name],
         'Wrong runtime archive')
    with (zipfile.ZipFile(archive) if win else tarfile.open(archive)) as upstream:
        def read(name):
            path = base + '/' + name
            with (upstream.open(path) if win else upstream.extractfile(path)) as data:
                return identity(data.read())
        return read('node.exe' if win else 'bin/node'), read('LICENSE')


def verify_package(path, target, cache, source, files, special):
    mac, win = target.startswith('mac-'), target.startswith('win-')
    base = 'Spyrm.app/Contents/' if mac else 'Spyrm/'
    res = base + ('Resources/' if mac else '')
    bins = base + ('MacOS/' if mac else '')
    node = bins + ('node.exe' if win else 'node')
    expected = {res + 'lab/' + name: record for name, record in files.items()}
    expected[res + 'spyrm-source.zip'] = source
    expected[node], expected[res + 'NODE-LICENSE.txt'] = reference(cache, target)
    if mac:
        launch = bins + 'Spyrm'
        expected[bins + 'SpyrmVision'] = None
        expected[launch] = expected[base + 'Info.plist'] = expected[base + '_CodeSignature/CodeResources'] = None
        entries_icns = b''
        for size, key in [(32, b'ic11'), (512, b'ic09')]:
            png = special['desktop/icon-' + str(size) + '.png']
            entries_icns += key + struct.pack('>I', len(png) + 8) + png
        expected[res + 'Spyrm.icns'] = identity(b'icns' + struct.pack('>I', len(entries_icns) + 8) + entries_icns)
    else:
        script = 'Spyrm.cmd' if win else 'Spyrm'
        launch = bins + script
        eol = b'\r\n' if win else b'\n'
        expected[launch] = identity(eol.join(special['desktop/' + script].splitlines()) + eol)
        guide = start_guide(special['docs/desktop.md'].decode('utf-8'))
        for link in re.findall(r'\]\(([^)\s]+)\)', guide):
            if not link.startswith(('https://', '#')):
                need(base + link.partition('#')[0] in expected, 'Broken START-HERE link ' + link)
        expected[base + 'START-HERE.md'] = identity(guide.encode('utf-8'))
    count = len(expected)
    with (tarfile.open(path, 'r|gz') if target.startswith('linux-') else zipfile.ZipFile(path)) as archive:
        for name, mode, size, open_part in entries(archive):
            need(name in expected, 'Unknown or duplicate archive member')
            match = expected.pop(name)
            need(stat.S_IMODE(mode) == (0o755 if name in (node, launch, bins + 'SpyrmVision') else 0o644), 'Unexpected mode ' + name)
            need(size == match[0] if match else 0 < size <= 4 * 1024 * 1024, 'Unexpected size ' + name)
            with open_part() as part:
                raw = part.read(size + 1)
            need(len(raw) == size and (not match or identity(raw) == match), 'Changed bytes ' + name)
            if name == node or (mac and name in (launch, bins + 'SpyrmVision')):
                native(raw, target)
            if mac and name in (launch, bins + 'SpyrmVision'):
                need(all(text not in raw for text in (b'/Users/', b'/private/var/', b'/home/')), 'Build path in Mac controller')
            if mac and name.endswith('/Info.plist'):
                meta = plistlib.loads(raw)
                need(meta['CFBundleShortVersionString'] == meta['CFBundleVersion'] == VERSION
                     and meta['LSMinimumSystemVersion'] == ('13.5' if target == 'mac-arm64' else '14.0')
                     and meta['CFBundleExecutable'] == 'Spyrm' and meta['CFBundleIdentifier'] == 'org.spyrm.desktop',
                     'Wrong Mac app metadata')
            if mac and name == base + '_CodeSignature/CodeResources':
                need('files2' in plistlib.loads(raw), 'Missing Mac resources seal')
            del raw
    need(not expected, 'Missing archive entries')
    print('Verified', target, count, 'files', checksum(path), flush=True)


def main(release, cache):
    index = json.loads((release / 'downloads.json').read_text())
    need(index['version'] == VERSION, 'Release version mismatch')
    seen = set()
    with zipfile.ZipFile(release / 'spyrm-source.zip') as contents:
        names = contents.namelist()
        need(len(names) == len(set(names)) and all(name and not name.startswith('/') and '\\' not in name and
             '..' not in name.split('/') for name in names), 'Unexpected source entry')
        files = {path: identity(contents.read(path)) for path in names}
        special = {path: contents.read(path) for path in names if path.startswith('desktop/') or path == 'docs/desktop.md'}
    source = identity((release / 'spyrm-source.zip').read_bytes())
    lines = []
    for record in index['items']:
        key = record['id']
        need(key not in seen and key in TARGETS + ['source', 'offline'], 'Unknown or duplicate key')
        seen.add(key)
        name = {'source': 'spyrm-source.zip', 'offline': 'spyrm-offline.html'}.get(
            key, 'spyrm-' + VERSION + '-' + key + ('.tar.gz' if key.startswith('linux-') else '.zip'))
        need(record['name'] == name, 'Unexpected package name')
        archive = release / name
        need(archive.is_file() and not archive.is_symlink() and archive.stat().st_size == record['bytes']
             and checksum(archive) == record['sha256'], 'Incorrect archive digest')
        lines.append(record['sha256'] + '  ' + name + '\n')
        if key in TARGETS:
            verify_package(archive, key, cache, source, files, special)
    need({'source', 'offline'} < seen, 'Incomplete package set')
    need(''.join(lines) == (release / 'SHA256SUMS').read_text(), 'Checksum file differs from release index')
    print('Checked', len(seen) - 2, 'desktop packages. Native startup still requires a host test.')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('Usage: python3 scripts/verify-desktop.py RELEASE CACHE')
    main(Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve())
