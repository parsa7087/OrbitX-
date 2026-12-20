# ORBIT X Stage 5 helper files

This temporary branch contains only the Stage 5 helper script and its audit manifest. It is not the production branch and must not be merged into production.

## Download from Codespaces terminal

Run from the existing `/workspaces/OrbitX-` terminal:

```bash
mkdir -p /tmp/orbitx-stage5-kit
curl -fL 'https://raw.githubusercontent.com/parsa7087/OrbitX-/stage5-archive-kit-20261221/stage5-kit/archive_verified_branches.py' -o /tmp/orbitx-stage5-kit/archive_verified_branches.py
curl -fL 'https://raw.githubusercontent.com/parsa7087/OrbitX-/stage5-archive-kit-20261221/stage5-kit/ARCHIVE-TARGETS.json' -o /tmp/orbitx-stage5-kit/ARCHIVE-TARGETS.json
curl -fL 'https://raw.githubusercontent.com/parsa7087/OrbitX-/stage5-archive-kit-20261221/stage5-kit/RENDER-SERVICES.tsv' -o /tmp/orbitx-stage5-kit/RENDER-SERVICES.tsv
python3 -m py_compile /tmp/orbitx-stage5-kit/archive_verified_branches.py
python3 -m json.tool /tmp/orbitx-stage5-kit/ARCHIVE-TARGETS.json >/dev/null
```

Then run the read-only dry-run from the repository root:

```bash
python3 /tmp/orbitx-stage5-kit/archive_verified_branches.py
```

Do not use `--archive` until the dry-run passes and all seven Render service mappings are confirmed against the live Render dashboard. The script creates annotated tags only; it never deletes branches, changes Render, or deploys the app.
