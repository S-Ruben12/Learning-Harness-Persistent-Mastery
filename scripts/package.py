"""Build the installable plugin ZIP (dist/ + README + LICENSE), never private data."""
from pathlib import Path
import hashlib
import json
import zipfile

root = Path(__file__).resolve().parent.parent
MANIFEST_SRC = json.loads((root / 'dist/manifest.json').read_text())
PLUGIN_ID = MANIFEST_SRC['id']
VERSION = MANIFEST_SRC['version']
out_dir = root / 'build'
out_dir.mkdir(exist_ok=True)
output = out_dir / f'{PLUGIN_ID}-{VERSION}.zip'
files = sorted(p for p in (root / 'dist').rglob('*') if p.is_file() and p.name != '.DS_Store')
files += [p for p in (root / 'README.md', root / 'LICENSE') if p.exists()]
assert all(not p.is_symlink() for p in files)
assert not any(part in {'data', '__pycache__', 'node_modules', 'legacy'} for p in files for part in p.relative_to(root).parts)
assert not (root / 'dist/backend.cjs').exists(), 'retired algebra runtime must not ship'
with zipfile.ZipFile(output, 'w', compression=zipfile.ZIP_DEFLATED) as archive:
    for p in files:
        archive.write(p, f'{PLUGIN_ID}/' + p.relative_to(root).as_posix())
with zipfile.ZipFile(output) as archive:
    assert archive.testzip() is None
    names = archive.namelist()
    assert len(names) == len(set(names)) == len(files)
    manifest = json.loads(archive.read(f'{PLUGIN_ID}/dist/manifest.json'))
    assert manifest['id'] == PLUGIN_ID and manifest['version'] == VERSION
    for key in ('main', 'backend', 'styles'):
        assert f'{PLUGIN_ID}/dist/' + manifest[key] in names
    assert f'{PLUGIN_ID}/dist/assets/graph-view.js' in names
print(json.dumps({'artifact': str(output.relative_to(root)), 'files': len(files), 'bytes': output.stat().st_size,
                  'sha256': hashlib.sha256(output.read_bytes()).hexdigest()}, indent=2))
