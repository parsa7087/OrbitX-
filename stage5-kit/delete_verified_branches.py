#!/usr/bin/env python3
"""ORBIT X Stage 6: guarded deletion of the 59 archived candidate branches.

Default mode is read-only. Actual deletion requires --delete and an exact
interactive confirmation. It never deletes tags, protected branches, the
temporary helper branch, PRs, or Render services.
"""
from __future__ import annotations

import argparse
import getpass
import json
import os
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

REPO = "parsa7087/OrbitX-"
PRODUCTION = "orbitx-math-render-v1347"
PRODUCTION_SHA = "66e3e85340b2ec5860d1f658b5fb8cb88d5b2de9a476ab862b9f81570fbfbd7c"
RENDER_WORKSPACE_ID = "tea-dce759c9v7es73a14b40"
GITHUB_API = "https://api.github.com"
RENDER_API = "https://api.render.com/v1"
HERE = Path(__file__).resolve().parent
MANIFEST = HERE / "ARCHIVE-TARGETS.json"


def git(args: list[str], *, check: bool = True, capture: bool = True) -> str:
    p = subprocess.run(["git", *args], text=True,
                       stdout=subprocess.PIPE if capture else None,
                       stderr=subprocess.PIPE if capture else None)
    if check and p.returncode:
        msg = ((p.stderr or p.stdout or "").strip() if capture else "")
        raise RuntimeError(f"git {' '.join(args)} failed ({p.returncode}): {msg}")
    return (p.stdout or "").strip() if capture else ""


def require(condition: bool, message: str) -> None:
    if not condition:
        raise RuntimeError(message)


def request_json(url: str, headers: dict[str, str], timeout: int = 30) -> Any:
    req = urllib.request.Request(
        url,
        headers={"Accept": "application/json", "User-Agent": "ORBIT-X-Stage6-Branch-Cleanup/1.0", **headers},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        body = exc.read(800).decode("utf-8", "replace")
        raise RuntimeError(f"HTTP {exc.code} from safety-check API: {body[:300]}") from None
    except Exception as exc:
        raise RuntimeError(f"Safety-check API request failed: {type(exc).__name__}: {exc}") from None


def read_remote_refs(args: list[str]) -> dict[str, str]:
    output = git(args)
    refs: dict[str, str] = {}
    for line in output.splitlines():
        bits = line.split("\t", 1)
        if len(bits) == 2:
            refs[bits[1]] = bits[0]
    return refs


def verify_checkout() -> Path:
    root = Path(git(["rev-parse", "--show-toplevel"]))
    os.chdir(root)
    branch = git(["branch", "--show-current"])
    require(branch == PRODUCTION, f"Must run from {PRODUCTION}; current branch is {branch!r}")
    dirty = git(["status", "--porcelain", "--untracked-files=all"])
    require(not dirty, "Working tree is not clean. Move the temporary helper files outside the repo; nothing was deleted.")
    remote = git(["remote", "get-url", "origin"]).strip().lower().removesuffix(".git")
    valid = {
        f"https://github.com/{REPO}".lower(),
        f"http://github.com/{REPO}".lower(),
        f"git@github.com:{REPO}".lower(),
        f"ssh://git@github.com/{REPO}".lower(),
    }
    require(remote in valid, f"origin is not the expected repository: {remote}")
    head = git(["rev-parse", "HEAD"])
    require(head == PRODUCTION_SHA, f"Production HEAD changed; expected {PRODUCTION_SHA}, found {head}")
    return root


def verify_github_cli() -> None:
    p = subprocess.run(["gh", "auth", "status", "--hostname", "github.com"],
                       text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    require(p.returncode == 0, "GitHub CLI authentication is not valid. Run gh auth status and sign in first.")


def verify_open_prs(candidates: set[str]) -> None:
    p = subprocess.run(
        ["gh", "api", f"repos/{REPO}/pulls?state=open&per_page=100"],
        text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    require(p.returncode == 0, "Could not read live open PRs with GitHub CLI.")
    prs = json.loads(p.stdout)
    require(isinstance(prs, list) and len(prs) < 100,
            "Could not conclusively enumerate all open PRs; stopping.")
    active_refs: set[str] = set()
    for pr in prs:
        head = (pr.get("head") or {}).get("ref")
        base = (pr.get("base") or {}).get("ref")
        if head:
            active_refs.add(head)
        if base:
            active_refs.add(base)
    overlap = sorted(candidates & active_refs)
    require(not overlap, "A candidate now participates in an open PR: " + ", ".join(overlap))
    print(f"[OK] Live open PRs checked: {len(prs)}; no candidate is a PR head or base.")


def verify_render(candidates: set[str], expected_services: list[dict[str, Any]]) -> None:
    token = os.environ.get("RENDER_API_KEY", "").strip()
    if not token:
        token = getpass.getpass("Render API key (Read-only Services permission; hidden input): ").strip()
    require(bool(token), "No Render API key supplied; stopping.")
    headers = {"Authorization": f"Bearer {token}"}
    cursor: str | None = None
    seen: set[str] = set()
    services: list[dict[str, Any]] = []
    while True:
        params = {"limit": "100", "includePreviews": "true", "ownerId": RENDER_WORKSPACE_ID}
        if cursor:
            params["cursor"] = cursor
        page = request_json(f"{RENDER_API}/services?{urllib.parse.urlencode(params)}", headers)
        require(isinstance(page, list), "Unexpected Render services response; stopping.")
        for item in page:
            svc = item.get("service") if isinstance(item, dict) else None
            require(isinstance(svc, dict), "Unrecognized Render service record; stopping.")
            services.append(svc)
        if not page:
            break
        next_cursor = page[-1].get("cursor") if isinstance(page[-1], dict) else None
        if not next_cursor:
            break
        require(next_cursor not in seen, "Render pagination cursor repeated; stopping.")
        seen.add(next_cursor)
        cursor = next_cursor

    names = {str(s.get("name") or "") for s in services}
    expected_names = {str(s.get("service") or "") for s in expected_services}
    require(names == expected_names, "Render service inventory differs from the audited seven-service snapshot; re-audit required.")
    expected_by_name = {s["service"]: s for s in expected_services}
    mismatches: list[str] = []
    attached: list[str] = []
    for svc in services:
        name = str(svc.get("name") or "")
        branch = svc.get("branch")
        state = "active-production" if svc.get("suspended") == "not_suspended" else svc.get("suspended")
        expected = expected_by_name[name]
        if branch != expected.get("branch") or state != expected.get("state"):
            mismatches.append(f"{name}: branch/state changed")
        if branch in candidates:
            attached.append(f"{name} -> {branch}")
        if svc.get("repo") and not branch:
            mismatches.append(f"{name}: repository-connected service has no readable branch")
    require(not mismatches, "Render snapshot mismatch: " + "; ".join(mismatches))
    require(not attached, "Candidate branch still connected to Render: " + "; ".join(attached))
    print(f"[OK] Live Render check: all {len(services)} services match; no candidate is connected.")


def verify_all(manifest: dict[str, Any], render_confirmed_by_operator: bool = False) -> tuple[list[dict[str, Any]], dict[str, str]]:
    snap = manifest["snapshot"]
    targets = manifest["targets"]
    require(snap.get("repository") == REPO, "Manifest repository mismatch.")
    require(snap.get("production_branch") == PRODUCTION, "Manifest production branch mismatch.")
    require(snap.get("production_sha") == PRODUCTION_SHA, "Manifest production SHA mismatch.")
    require(len(targets) == 59, f"Expected exactly 59 targets; found {len(targets)}.")
    branches = [x["branch"] for x in targets]
    tag_names = [x["tag_name"] for x in targets]
    require(len(set(branches)) == 59, "Duplicate branch in manifest.")
    require(len(set(tag_names)) == 59, "Duplicate tag name in manifest.")
    protected = set(snap["protected_branches"])
    candidates = set(branches)
    require(len(protected) == 14, "Protected-branch snapshot count changed; re-audit required.")
    require(not (protected & candidates), "Manifest candidate overlaps protected branches.")

    root = verify_checkout()
    verify_github_cli()
    git(["fetch", "origin", "--tags"])
    heads = read_remote_refs(["ls-remote", "--heads", "origin"])
    tags = read_remote_refs(["ls-remote", "--tags", "origin"])
    prod_sha = heads.get(f"refs/heads/{PRODUCTION}")
    require(prod_sha == PRODUCTION_SHA, f"Remote Production SHA changed: {prod_sha}")

    for name in protected:
        require(f"refs/heads/{name}" in heads, f"Protected branch missing: {name}")

    for item in targets:
        branch = item["branch"]
        expected = item["expected_sha"]
        actual = heads.get(f"refs/heads/{branch}")
        require(actual == expected, f"Candidate branch changed/missing: {branch}; expected {expected}, found {actual}")
        tag = item["tag_name"]
        tag_ref = f"refs/tags/{tag}"
        peeled_ref = tag_ref + "^{}"
        require(tag_ref in tags and peeled_ref in tags,
                f"Archive tag missing or not annotated: {tag}")
        require(tags[peeled_ref] == expected,
                f"Archive tag points to wrong commit: {tag}; expected {expected}, found {tags.get(peeled_ref)}")

    print("[OK] All 59 candidate branches still match their audited commit SHA.")
    print("[OK] All 59 remote annotated tags point to the exact expected commit SHA.")
    print("[OK] All 14 protected branches exist and are outside the deletion list.")
    verify_open_prs(candidates)
    if render_confirmed_by_operator:
        services = snap.get("render_services") or []
        require(len(services) == 7, "Audited Render snapshot must contain exactly seven services.")
        require(not any(s.get("branch") in candidates for s in services),
                "A candidate branch appears in the audited Render service snapshot.")
        print("[INFO] Using operator confirmation for the connected live Render audit performed on 2026-12-21.")
        confirmation = input("Confirm the seven live Render services still match the audited snapshot. Type RENDER-LIVE-AUDIT-CONFIRMED: ").strip()
        require(confirmation == "RENDER-LIVE-AUDIT-CONFIRMED",
                "Render audit confirmation not supplied; stopping.")
        print("[OK] Render gate confirmed against the connected live audit snapshot.")
    else:
        verify_render(candidates, snap["render_services"])
    print("[OK] Production branch and SHA remain unchanged.")
    return targets, heads


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--delete", action="store_true",
                        help="actually delete the 59 verified branches after exact interactive confirmation")
    parser.add_argument("--render-live-audit-confirmed", action="store_true",
                        help="use the connected live Render audit from 2026-12-21 with an explicit interactive confirmation instead of supplying a Render API key")
    args = parser.parse_args()
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    targets, _ = verify_all(manifest, render_confirmed_by_operator=args.render_live_audit_confirmed)
    branches = [x["branch"] for x in targets]

    print("\n[READY] 59 branches passed all live checks.")
    print("[INFO] A Git push dry-run will be performed; this does not delete anything.")
    git(["push", "--dry-run", "--atomic", "origin", "--delete", *branches], capture=False)

    if not args.delete:
        print("\n[DRY-RUN] No branches were deleted.")
        print("Review this result, then rerun with --delete only when ready.")
        return 0

    print("\nWARNING: This permanently removes 59 remote branch refs from GitHub.")
    confirm = input("Type DELETE-59-BRANCHES to proceed: ").strip()
    require(confirm == "DELETE-59-BRANCHES", "Confirmation not supplied; no branches deleted.")
    git(["push", "--atomic", "origin", "--delete", *branches], capture=False)

    after = read_remote_refs(["ls-remote", "--heads", "origin"])
    remaining = [b for b in branches if f"refs/heads/{b}" in after]
    require(not remaining, "Some branches remain after deletion: " + ", ".join(remaining))
    git_dir = Path(git(["rev-parse", "--git-dir"]))
    if not git_dir.is_absolute():
        git_dir = Path.cwd() / git_dir
    report_path = git_dir / "orbitx-stage6-delete-result.json"
    report = {
        "repository": REPO,
        "production_branch": PRODUCTION,
        "production_sha": PRODUCTION_SHA,
        "deleted_branch_count": len(branches),
        "deleted_branches": branches,
        "all_archive_tags_preserved": True,
        "verified_absent_from_remote": len(branches),
        "completed": True,
    }
    report_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"[SUCCESS] All {len(branches)} branches deleted and verified absent.")
    print(f"[REPORT] {report_path}")
    print("[SAFETY] Production, protected branches, PRs, tags, files, and Render services were not deleted.")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        print("[STOP] Interrupted. No automatic retry is performed.", file=sys.stderr)
        raise SystemExit(130)
    except Exception as exc:
        print(f"[ABORT] {exc}", file=sys.stderr)
        print("[SAFETY] No branch deletion was confirmed by this run.", file=sys.stderr)
        raise SystemExit(2)
