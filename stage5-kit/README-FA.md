# ORBIT X Stage 5–6 helper files

This temporary helper branch is separate from Production and must not be merged into Production. It contains the audited manifest, the archive script, the guarded Stage 6 deletion script, and a recovery script.

## Download audit manifest and guarded scripts

Run from the existing `/workspaces/OrbitX-` Codespaces terminal:

```bash
mkdir -p /tmp/orbitx-stage6
curl -fL 'https://raw.githubusercontent.com/parsa7087/OrbitX-/stage5-archive-kit-20261221/stage5-kit/ARCHIVE-TARGETS.json' -o /tmp/orbitx-stage6/ARCHIVE-TARGETS.json
curl -fL 'https://raw.githubusercontent.com/parsa7087/OrbitX-/stage5-archive-kit-20261221/stage5-kit/delete_verified_branches.py' -o /tmp/orbitx-stage6/delete_verified_branches.py
curl -fL 'https://raw.githubusercontent.com/parsa7087/OrbitX-/stage5-archive-kit-20261221/stage5-kit/restore_archived_branches.py' -o /tmp/orbitx-stage6/restore_archived_branches.py
python3 -m py_compile /tmp/orbitx-stage6/delete_verified_branches.py /tmp/orbitx-stage6/restore_archived_branches.py
python3 -m json.tool /tmp/orbitx-stage6/ARCHIVE-TARGETS.json >/dev/null
```

## Stage 6: delete the 59 archived branch refs

From the repository root, confirm the production checkout and clean working tree before running:

```bash
cd /workspaces/OrbitX-
git status --short --branch
git branch --show-current
git rev-parse HEAD
```

The current production branch must be `orbitx-math-render-v1347`, at the exact SHA in the manifest, with a clean working tree.

First run the read-only preflight and atomic push dry-run:

```bash
python3 /tmp/orbitx-stage6/delete_verified_branches.py --render-live-audit-confirmed
```

Only if all 59 branches, all 59 annotated tags, all 14 protected branches, the current open PR list, the Production SHA, and the previously live-verified seven-service Render inventory pass, the script prints `[READY]` and `[DRY-RUN] No branches were deleted.`

Actual deletion is a separate operation. It requires rerunning with `--delete` and typing the exact phrase `DELETE-59-BRANCHES`. The script performs the preflight and dry-run again before asking. It uses an atomic push and verifies every candidate ref is absent afterward. It does not delete tags, the helper branch, protected branches, PRs, files, Render services, or Production.

## Recovery: recreate deleted branches

The annotated tags retain each original commit, and this helper branch retains the manifest mapping each original branch name to its exact commit SHA. To check recovery readiness without changing anything:

```bash
cd /workspaces/OrbitX-
python3 /tmp/orbitx-stage6/restore_archived_branches.py
```

To recreate missing refs only, after reviewing the dry-run:

```bash
python3 /tmp/orbitx-stage6/restore_archived_branches.py --restore
```

The recovery script verifies all 59 annotated tags and their peeled commit SHAs, confirms Production and all 14 protected branches remain present, and performs an atomic create-only push. It skips a branch already at its exact expected SHA and stops if a branch exists at a different SHA. It never force-pushes, moves, or deletes an existing branch. When it asks, type `RESTORE-59-BRANCHES` to confirm.

Keep the `stage5-archive-kit-20261221` helper branch and all `archive/orbitx-20261221/*` tags. Those are the recovery map and retained commit references.