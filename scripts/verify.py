"""Run the release tests and capture their real output in VERIFICATION.txt.

    python3 scripts/verify.py           # unit + DOM tests (needs `npm install`)
    python3 scripts/verify.py --host    # also host tests; see test/host/README.md
"""
from pathlib import Path
from datetime import datetime, timezone
import os
import shutil
import subprocess
import sys

root = Path(__file__).resolve().parent.parent
commands = [['node', '--test', *[str(p.relative_to(root)) for p in sorted((root / 'test').glob('*.test.cjs'))]]]
cwd_for = {}
if '--host' in sys.argv:
    src = os.environ.get('LH_HOST_SRC')
    if not src:
        raise SystemExit('Set LH_HOST_SRC to a disposable LearnHarness checkout (see test/host/README.md).')
    host_src = Path(src)
    target = host_src / 'tests' / 'zz-mastery-new-node.test.ts'
    shutil.copyfile(root / 'test/host/host-new-node.test.ts', target)
    commands += [[sys.executable, 'test/host/host-graph-smoke.py'], ['node', 'test/host/browser-smoke.cjs'],
                 ['env', 'LH_MASTERY_DIST=' + str(root / 'dist'), 'NODE_ENV=test',
                  str(host_src / 'node_modules/.bin/tsx'), '--test', str(target)]]
    cwd_for[len(commands) - 1] = host_src

parts = ['Verification UTC: ' + datetime.now(timezone.utc).isoformat()]
failed = False
for i, command in enumerate(commands):
    result = subprocess.run(command, cwd=cwd_for.get(i, root), stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, text=True, timeout=300)
    entry = '$ ' + ' '.join(command) + '\n' + result.stdout + '\nExit: ' + str(result.returncode)
    parts.append(entry)
    print(entry)
    failed |= result.returncode != 0
# Paths under the home directory are replaced so the file is safe to share.
text = '\n\n'.join(parts) + '\n'
text = text.replace(str(Path.home()), '~')
(root / 'VERIFICATION.txt').write_text(text)
raise SystemExit(1 if failed else 0)
