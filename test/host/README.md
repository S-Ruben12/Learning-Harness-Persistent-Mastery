# Host tests (optional)

These run against a **disposable** copy of LearnHarness 0.7.0, never your real data.

```sh
git clone --depth 1 https://github.com/amosblomqvist/learnharness /tmp/lh-host
cd /tmp/lh-host && npm install
```

| Test | What it checks | Needs |
| --- | --- | --- |
| `host-new-node.test.ts` | Tool loadout and the catch-up turn for nodes added after a session's last turn, using the app's real plugin runtime and an offline fake model | `LH_HOST_SRC` |
| `host-graph-smoke.py` | Plugin discovery, RPC, persistence after re-enable, and asset serving on a running host | running host, `LH_URL`, `LH_DISPOSABLE=1` |
| `browser-smoke.cjs` | Mastery tab in Chromium: closed folders, detail panel, search, exports | running host, `CHROME_PATH`; optional `LH_EXPECTED_NODES`, `SCREENSHOT_DIR` |

Start the host with its own throwaway data directory (`LH_DATA_DIR`, `LH_AUTH_FILE`), copy `dist/` into
`$LH_DATA_DIR/plugins/learnharness-mastery/dist/` and enable the plugin. Then:

```sh
LH_HOST_SRC=/tmp/lh-host LH_URL=http://127.0.0.1:4870 LH_DISPOSABLE=1 \
CHROME_PATH="/path/to/chrome" python3 scripts/verify.py --host
```

Restart the host after replacing `dist/`; swapping files under a running host makes later plugin calls return 409.
These tests prove wiring, not that a real model will call the tools.
