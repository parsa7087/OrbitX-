#!/usr/bin/env python3
"""Safely recreate missing ORBIT X branches from their verified annotated archive tags.

This script only CREATES missing refs. It never force-pushes, moves, or deletes
an existing branch. If a branch exists at a different SHA, it stops.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

REPO = "parsa7087/OrbitX-"
PRODUCTION = "orbitx-math-render-v1347"
PRODUCTION_SHA = "66e3e85340b2ec5860d1f658b5fb8cb88d5b2de9a476ab862b9f81570fbfbd7c"
MANIFEST = Path(__file__).with_name("ARCHIVE-TARGETS.json")


class Stop(Exception):
    pass


def require(condition: bool, message: str) -> None:
    if not condition:
        raise Stop(message)


def git(*args: str, capture: bool = True) -> str:
    p = subprocess.run(
        ["git", *args],
        text=True,
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.PIPE if capture else None,
    )
    if p.returncode:
        detail = (p.stderr or "").strip() if capture else ""
        raise Stop(f"git {' '.join(args)} failed (exit {p.returncode}): {detail}")
    return (p.stdout or "").strip() if capture else ""


def parse_ls_remote(args: list[str]) -> dict[str, str]:
    output = git(*args)
    result: dict[str, str] = {}
    for line in output.splitlines():
        bits = line.split()
        if len(bits) == 2:
            result[bits[1]] = bits[0]
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--restore",
        action="store_true",
        help="create only missing branches after exact interactive confirmation",
    )
    args = parser.parse_args()

    require(MANIFEST.is_file(), f"Manifest not found beside script: {MANIFEST}")
    manifest: dict[str, Any] = json.loads(MANIFEST.read_text(encoding="utf-8"))
    snap = manifest["snapshot"]
    targets = manifest["targets"]

    require(snap.get("repository") == REPO, "Manifest repository mismatch.")
    require(snap.get("production_branch") == PRODUCTION, "Production branch mismatch.")
    require(snap.get("production_sha") == PRODUCTION_SHA, "Production SHA mismatch.")
    require(len(targets) == 59, f"Expected 59 archived branches, found {len(targets)}.")

    branches = [x["branch"] for x in targets]
    tag_names = [x["tag_name"] for x in targets]
    require(len(set(branches)) == 59, "Duplicate branch name in manifest.")
    require(len(set(tag_names)) == 59, "Duplicate archive tag in manifest.")
    protected = set(snap["protected_branches"])
    require(len(protected) == 14, "Protected-branch manifest count mismatch.")
    require(not (protected & set(branches)), "A target overlaps a protected branch.")

    root = Path(git("rev-parse", "--show-toplevel")).resolve()
    remote = git("remote", "get-url", "origin").lower().removesuffix(".git")
    require(
        remote in {
            "https://github.com/parsa7087/orbitx-",
            "git@github.com:parsa7087/orbitx-",
            "ssh://git@github.com/parsa7087/orbitx-",
        },
        f"Unexpected origin remote: {remote}",
    )

    git("fetch", "origin", "--tags")
    heads = parse_ls_remote(["ls-remote", "--heads", "origin"])
    tags = parse_ls_remote(["ls-remote", "--tags", "origin"])

    require(
        heads.get(f"refs/heads/{PRODUCTION}") == PRODUCTION_SHA,
        "Production branch SHA changed; refusing recovery.",
    )
    for name in protected:
        require(f"refs/heads/{name}" in heads, f"Protected branch missing: {name}")

    missing: list[str] = []
    for item in targets:
        branch = item["branch"]
        expected = item["expected_sha"]
        actual = heads.get(f"refs/heads/{branch}")
        if actual is not None:
            require(
                actual == expected,
                f"Branch {branch} already exists at a different SHA; it will not be overwritten.",
            )
        else:
            missing.append(branch)

        tag_ref = f"refs/tags/{item['tag_name']}"
        require(
            tag_ref in tags and f"{tag_ref}^{{}}" in tags,
            f"Missing or non-annotated archive tag: {item['tag_name']}",
        )
        require(
            tags[f"{tag_ref}^{{}}"] == expected,
            f"Archive tag does not point to expected commit: {item['tag_name']}",
        )

    print(f"[OK] All {len(targets)} annotated archive tags match their exact expected commit SHA.")
    print(f"[OK] Production and all {len(protected)} protected branches are intact.")
    print(f"[INFO] Repository root: {root}")
    print(f"[INFO] Branches already present and correct: {len(targets) - len(missing)}")
    print(f"[INFO] Missing branches to recreate: {len(missing)}")

    if not missing:
        print("[DONE] All 59 archived branches already exist at their expected SHAs.")
        return 0

    refspecs = [
        f"{next(x['expected_sha'] for x in targets if x['branch'] == branch)}:refs/heads/{branch}"
        for branch in missing
    ]
    print("[INFO] Checking an atomic, create-only push. No branch is changed by this dry-run.")
    git("push", "--dry-run", "--atomic", "origin", *refspecs, capture=False)

    if not args.restore:
        print("[DRY-RUN] No branches were restored.")
        print("Review the result, then rerun with --restore only when recovery is needed.")
        return 0

    print("\nWARNING: This will recreate only the missing archived branch names.")
    confirm = input("Type RESTORE-59-BRANCHES to proceed: ").strip()
    require(confirm == "RESTORE-59-BRANCHES", "Confirmation not supplied; no branches restored.")

    git("push", "--atomic", "origin", *refspecs, capture=False)

    after = parse_ls_remote(["ls-remote", "--heads", "origin"])
    for item in targets:
        require(
            after.get(f"refs/heads/{item['branch']}") == item["expected_sha"],
            f"Post-restore SHA verification failed for {item['branch']}.",
        )

    git_dir = Path(git("rev-parse", "--git-dir"))
    if not git_dir.is_absolute():
        git_dir = root / git_dir
    report_path = git_dir / "orbitx-stage6-restore-result.json"
    report = {
        "repository": REPO,
        "restored_branch_count": len(missing),
        "verified_branch_count": len(targets),
        "restored_branches": missing,
        "all_archive_tags_preserved": True,
        "completed": True,
    }
    report_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"[SUCCESS] All {len(targets)} branch refs are present at their exact expected SHAs.")
    print(f"[REPORT] {report_path}")
    print("[SAFETY] Existing refs were never force-updated or deleted.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        print("[STOP] Interrupted. No automatic retry is performed.", file=sys.stderr)
        raise SystemExit(130)
    except Exception as exc:
        print(f"[ABORT] {exc}", file=sys.stderr)
        print("[SAFETY] Existing branch refs were never overwritten.", file=sys.stderr)
        raise SystemExit(2)
