"""Seal or restore the owner-maintained web interface and search engine."""

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
CLIENT = ROOT / 'client'
SITE = ROOT / 'web'
SEALED = CLIENT / 'source.tar.age'
TOOL = ROOT / '.cache/age/age'
AGE = str(TOOL) if TOOL.is_file() else shutil.which('age')
IDENTITY = Path.home() / '.config/scifact-search-lab/client.key'
ENGINE = ['src/ir.js', 'scripts/index.mjs', 'scripts/search.mjs',
          'scripts/encode_query.py', 'scripts/benchmark.mjs']
FILES = ENGINE + ['web/index.html'] + ['web/src/' + name for name in (
    'assets.js', 'encoder.js', 'explorer.js', 'library.js', 'main.js', 'map.js',
    'notebook.js', 'search-worker.js', 'style.css')]


def sync_tools():
    SITE.mkdir(exist_ok=True)
    for folder in ('scripts', 'tests'):
        (SITE / folder).mkdir(exist_ok=True)
    paths = [CLIENT / p for p in ('package.json', 'package-lock.json', 'vite.config.js', 'TERMS.txt')]
    paths += list((CLIENT / 'scripts').glob('*.mjs')) + list((CLIENT / 'tests').glob('*.js'))
    for path in paths:
        target = SITE / path.relative_to(CLIENT)
        if not target.exists() or path.read_bytes() != target.read_bytes():
            shutil.copyfile(path, target)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_source():
    data = {}
    for name in FILES:
        path = ROOT / name
        if path.resolve() != path or not path.is_file():
            raise ValueError(f'Expected a regular file at {name}. Restore the project before sealing.')
        data[name] = path.read_bytes()
    return data


def seal(identity):
    source = read_source()
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode='w') as archive:
        for name, data in source.items():
            info = tarfile.TarInfo(name)
            info.size = len(data)
            info.mode = 0o644
            archive.addfile(info, io.BytesIO(data))
    payload = buffer.getvalue()
    sealed = subprocess.run([AGE, '-R', str(CLIENT / 'recipient.txt')], input=payload,
                            check=True, stdout=subprocess.PIPE).stdout
    if source != decrypt(sealed, identity):
        raise ValueError('Encrypted source round trip failed')
    with tempfile.NamedTemporaryFile(dir=CLIENT, delete=False) as file:
        file.write(sealed)
        temp = Path(file.name)
    temp.replace(SEALED)
    hashes = {name: digest(value) for name, value in source.items()}
    (CLIENT / 'manifest.json').write_text(json.dumps(hashes, indent=2) + '\n')
    print('Sealed and verified', len(source), 'source files.')


def decrypt(data, identity):
    plain = subprocess.run([AGE, '-d', '-i', str(identity)], input=data, check=True, stdout=subprocess.PIPE).stdout
    with tarfile.open(fileobj=io.BytesIO(plain), mode='r:') as archive:
        members = archive.getmembers()
        if sorted(m.name for m in members) != sorted(FILES) or not all(m.isfile() for m in members):
            raise ValueError('Unexpected source archive layout')
        return {m.name: archive.extractfile(m).read() for m in members}


def restore(identity):
    files = decrypt(SEALED.read_bytes(), identity)
    if json.loads((CLIENT / 'manifest.json').read_text()) != {n: digest(v) for n, v in files.items()}:
        raise ValueError('Source files differ from the recorded release')
    for name, data in files.items():
        path = ROOT / name
        if path.resolve() != path:
            raise ValueError(f'Refusing to restore through a symlink at {name}.')
        if path.exists() and path.read_bytes() != data:
            raise ValueError(f'Local edit in {name}. Back up or seal your work before restoring.')
    for name, data in files.items():
        path = ROOT / name
        path.parent.mkdir(exist_ok=True)
        if not path.exists():
            path.write_bytes(data)
    print('Restored and verified', len(files), 'source files.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['seal','restore','sync','check','public'])
    args = parser.parse_args()
    identity = Path(os.environ.get('SCIFACT_IDENTITY', IDENTITY))
    if args.action in ('restore','seal') and (not AGE or not identity.is_file()):
        raise SystemExit('Owner access required. See client/README.md for recovery instructions.')
    if args.action == 'public':
        expected = json.loads((CLIENT / 'manifest.json').read_text())
        if set(expected) != set(FILES):
            raise SystemExit('Release manifest has unexpected paths.')
        tracked = subprocess.check_output(['git', 'ls-files', '-z', '--', *FILES], cwd=ROOT)
        if tracked:
            raise SystemExit('Editable application files found in public Git index.')
        print('All protected source paths are outside the public Git index.')
        return
    if args.action == 'check':
        expected = json.loads((CLIENT / 'manifest.json').read_text())
        if {n: digest(d) for n,d in read_source().items()} != expected:
            raise SystemExit('The project has unsealed changes.')
        return
    sync_tools()
    if args.action == 'seal':
        seal(identity)
    elif args.action == 'restore':
        restore(identity)


if __name__ == '__main__':
    main()
