"""Make local release artifacts from an allowlisted source ZIP and verified Node archives.

Usage: python3 scripts/desktop.py RUNTIME_DIR NEW_OUTPUT_DIR [platform ...]
On macOS the default targets are all six platforms. No network or publishing.
"""
# SPDX-License-Identifier: MIT
import gzip
import hashlib
import json
import os
import platform
import plistlib
import re
import shutil
import stat
import struct
import subprocess
import sys
import tarfile
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NODE = json.loads((ROOT / 'desktop/runtime.json').read_text())
VERSION = json.loads((ROOT / 'package.json').read_text())['version']
TARGETS = ['mac-arm64', 'mac-x64', 'linux-x64', 'linux-arm64', 'win-x64', 'win-arm64']
if not re.fullmatch(r'\d+\.\d+\.\d+', VERSION):
    raise ValueError('Expected a three-part version')


def checksum(path):
    digest = hashlib.sha256()
    with path.open('rb') as src:
        for chunk in iter(lambda: src.read(1024 * 1024), b''):
            digest.update(chunk)
    return digest.hexdigest()


def run(*args):
    subprocess.run(args, cwd=ROOT, check=True)


def copy_one(source, dest, mode=0o644):
    dest.parent.mkdir(parents=True, exist_ok=True)
    with dest.open('xb') as out:
        shutil.copyfileobj(source, out)
    dest.chmod(mode)


def install_runtime(cache, target, directory, resources):
    windows = target.startswith('win-')
    stem = 'node-v' + NODE['version'] + '-' + target.replace('mac-', 'darwin-')
    archive = cache / (stem + ('.zip' if windows else '.tar.gz'))
    if checksum(archive) != NODE['hashes'][archive.name]:
        raise ValueError('Wrong Node archive for ' + target)
    # Never extract the rest of the upstream tar/zip, including links.
    with (zipfile.ZipFile(archive) if windows else tarfile.open(archive)) as src:
        for member, dest, mode in [
            ('node.exe' if windows else 'bin/node', directory / ('node.exe' if windows else 'node'), 0o755),
            ('LICENSE', resources / 'NODE-LICENSE.txt', 0o644)
        ]:
            name = stem + '/' + member
            with (src.open(name) if windows else src.extractfile(name)) as data:
                copy_one(data, dest, mode)


def mac_app(folder, resources, binaries, arch, cache):
    # The build host lacks the Intel Swift compatibility archive for macOS 13.
    minimum = '13.5' if arch == 'arm64' else '14.0'
    target = ('arm64' if arch == 'arm64' else 'x86_64') + '-apple-macosx' + minimum
    # The two original PNGs are stored losslessly in the Finder icon container.
    entries = bytearray()
    for size, key in [(32, b'ic11'), (512, b'ic09')]:
        png = (resources / 'lab/desktop' / ('icon-' + str(size) + '.png')).read_bytes()
        if png[:8] != b'\x89PNG\r\n\x1a\n' or struct.unpack('>II', png[16:24]) != (size, size):
            raise ValueError('Unexpected app icon')
        entries += key + struct.pack('>I', len(png) + 8) + png
    (resources / 'Spyrm.icns').write_bytes(b'icns' + struct.pack('>I', len(entries) + 8) + entries)
    settings = dict(CFBundleIconFile='Spyrm.icns', CFBundleIdentifier='org.spyrm.desktop', CFBundleName='Spyrm',
                    CFBundleDisplayName='Spyrm', CFBundleExecutable='Spyrm',
                    CFBundlePackageType='APPL', CFBundleShortVersionString=VERSION,
                    CFBundleVersion=VERSION, LSMinimumSystemVersion=minimum,
                    NSPrincipalClass='NSApplication', NSHighResolutionCapable=True,
                    NSAppTransportSecurity={'NSAllowsLocalNetworking': True})
    (folder / 'Contents/Info.plist').write_bytes(plistlib.dumps(settings))
    run('xcrun', 'swiftc', '-swift-version', '5', '-O', '-target', target, '-module-cache-path',
        cache / ('SwiftCache-' + arch), 'desktop/Mac.swift', '-o', binaries / 'Spyrm')
    helper = binaries / 'SpyrmVision'
    run('xcrun', 'swiftc', '-swift-version', '5', '-O', '-target', target, '-module-cache-path',
        cache / ('SwiftCache-' + arch), 'integrations/Inspect.swift', '-o', helper)
    run('/usr/bin/codesign', '--force', '--sign', '-', '--timestamp=none', helper)
    # Local code integrity only. This is neither Developer ID nor notarization.
    run('/usr/bin/codesign', '--force', '--sign', '-', '--timestamp=none', folder)
    run('/usr/bin/codesign', '--verify', '--deep', '--strict', folder)


def pack(folder, output):
    if output.name.endswith('.tar.gz'):
        with output.open('xb') as file, gzip.GzipFile(fileobj=file, mode='wb', filename='', mtime=0, compresslevel=6) as gzip_file:
            with tarfile.open(fileobj=gzip_file, mode='w|') as tar:
                for path in sorted(folder.rglob('*')):
                    if not path.is_file():
                        continue
                    info = tar.gettarinfo(str(path), path.relative_to(folder.parent).as_posix())
                    info.uid = info.gid = info.mtime = 0
                    info.uname = info.gname = ''
                    with path.open('rb') as stream:
                        tar.addfile(info, stream)
    else:
        with zipfile.ZipFile(output, 'x', compression=zipfile.ZIP_DEFLATED) as archive:
            for path in sorted(folder.rglob('*')):
                if path.is_symlink():
                    raise ValueError('Unexpected link in distribution')
                if not path.is_file():
                    continue
                entry = zipfile.ZipInfo(path.relative_to(folder.parent).as_posix(), (2000, 1, 1, 0, 0, 0))
                entry.create_system = 3
                entry.external_attr = (stat.S_IFREG | stat.S_IMODE(path.stat().st_mode)) << 16
                entry.compress_type = zipfile.ZIP_DEFLATED
                with path.open('rb') as inp, archive.open(entry, 'w') as out:
                    shutil.copyfileobj(inp, out)


def start_guide(text):
    """Resolve guide links from the Windows/Linux archive root."""
    def target(match):
        link = match[1]
        if link.startswith('../'):
            return '](lab/' + link[3:] + ')'
        return '](lab/docs/' + link + ')'
    return re.sub(r'\]\((?![a-z]+:|#|/)([^)\s]+)\)', target, text)


def assemble(target, cache, out, source):
    mac = target.startswith('mac-')
    linux = target.startswith('linux-')
    ext = '.tar.gz' if linux else '.zip'
    artifact = out / ('spyrm-' + VERSION + '-' + target + ext)
    with tempfile.TemporaryDirectory(prefix='spyrm-build-') as temp:
        folder = Path(temp) / ('Spyrm.app' if mac else 'Spyrm')
        resources = folder / 'Contents/Resources' if mac else folder
        bins = folder / 'Contents/MacOS' if mac else folder
        install_runtime(cache, target, bins, resources)
        # Everything visible to the private server, including its own source
        # download, must come from the exact reviewed source archive.
        with zipfile.ZipFile(source) as package:
            for file in package.namelist():
                if file.startswith('/') or '..' in file.split('/') or '\\' in file:
                    raise ValueError('Unexpected source path')
                with package.open(file) as stream:
                    copy_one(stream, resources / 'lab' / file)
        with source.open('rb') as stream:
            copy_one(stream, resources / 'spyrm-source.zip')
        if mac:
            mac_app(folder, resources, bins, target.split('-')[1], cache)
        else:
            launch = 'Spyrm' if linux else 'Spyrm.cmd'
            lines = (resources / 'lab' / 'desktop' / launch).read_text().splitlines()
            eol = '\n' if linux else '\r\n'
            (folder / launch).write_bytes((eol.join(lines)+eol).encode())
            (folder / launch).chmod(0o755)
            start = start_guide((resources / 'lab/docs/desktop.md').read_text(encoding='utf-8'))
            (folder / 'START-HERE.md').write_text(start)
        pack(folder, artifact)
    return artifact


def main():
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    cache = Path(sys.argv[1]).resolve()
    out = Path(sys.argv[2]).resolve()
    targets = sys.argv[3:] or [key for key in TARGETS if platform.system() == 'Darwin' or not key.startswith('mac-')]
    if not set(targets) <= set(TARGETS) or len(targets) != len(set(targets)):
        raise SystemExit('Choose distinct targets from '+', '.join(TARGETS))
    out.mkdir(mode=0o755, parents=True)
    source = out / 'spyrm-source.zip'
    run('node', 'scripts/package.mjs', source)
    run('node', 'scripts/offline.mjs', out / 'spyrm-offline.html')
    records = []

    def record(key, path):
        records.append(dict(id=key, name=path.name, bytes=path.stat().st_size, sha256=checksum(path)))
        print(key, path.name, records[-1]['bytes'], flush=True)

    record('source', source)
    record('offline', out / 'spyrm-offline.html')
    for target in targets:
        record(target, assemble(target, cache, out, source))
    (out / 'downloads.json').write_text(json.dumps(dict(version=VERSION, items=records), indent=2)+'\n')
    (out / 'SHA256SUMS').write_text(''.join(item['sha256']+'  '+item['name']+'\n' for item in records))


if __name__ == '__main__':
    main()
