#!/usr/bin/env python3
"""Safely create and atomically push 59 annotated archival tags. Never deletes branches."""
from __future__ import annotations
import argparse, json, os, subprocess, sys
from pathlib import Path

HERE=Path(__file__).resolve().parent
MANIFEST=HERE/'ARCHIVE-TARGETS.json'
REPO='parsa7087/OrbitX-'

def run(args, *, check=True, capture=True):
    p=subprocess.run(args, text=True, stdout=subprocess.PIPE if capture else None,
                     stderr=subprocess.PIPE if capture else None)
    if check and p.returncode:
        msg=(p.stderr or p.stdout or '').strip()
        raise RuntimeError(f"command failed ({p.returncode}): {' '.join(args)}\n{msg}")
    return p

def require(condition, message):
    if not condition: raise RuntimeError(message)

def ref_sha(remote, ref):
    p=run(['git','ls-remote',remote,ref])
    lines=[x.split() for x in p.stdout.splitlines() if x.strip()]
    return lines[0][0] if lines else None

def remote_tag_state(remote, tag):
    p=run(['git','ls-remote','--tags',remote,f'refs/tags/{tag}',f'refs/tags/{tag}^{{}}'])
    found={}
    for line in p.stdout.splitlines():
        parts=line.split()
        if len(parts)==2: found[parts[1]]=parts[0]
    return found

def main():
    ap=argparse.ArgumentParser(description='Create the 59 audited annotated tags. Does not delete branches.')
    ap.add_argument('--archive',action='store_true',help='create local annotated tags and atomically push them')
    ap.add_argument('--manifest',type=Path,default=MANIFEST,help='path to ARCHIVE-TARGETS.json')
    args=ap.parse_args()
    data=json.loads(args.manifest.read_text(encoding='utf-8'))
    snap=data['snapshot']; targets=data['targets']; prod=snap['production_branch']; expected_prod=snap['production_sha']
    require(len(targets)==59,'manifest target count is not exactly 59; stopping')
    require(len({x['branch'] for x in targets})==59,'duplicate target branch in manifest; stopping')
    require(len({x['tag_name'] for x in targets})==59,'duplicate tag name in manifest; stopping')
    root=run(['git','rev-parse','--show-toplevel']).stdout.strip()
    require(root,'not inside a Git working tree')
    remotes=run(['git','remote']).stdout.split()
    require('origin' in remotes,'remote named origin not found')
    origin=run(['git','remote','get-url','origin']).stdout.strip().lower()
    normalized_origin=origin.replace(':','/')
    require('github.com/parsa7087/orbitx-' in normalized_origin,'origin does not point to parsa7087/OrbitX-')
    branch=run(['git','branch','--show-current']).stdout.strip()
    require(branch==prod,f'checkout must be exactly {prod}; current branch is {branch!r}')
    dirty=run(['git','status','--porcelain','--untracked-files=all']).stdout.strip()
    require(not dirty,'working tree/index is not clean; commit/stash or move changes before continuing')

    print('Read-only preflight: fetching current remote refs...')
    run(['git','fetch','origin'],capture=False)
    local_head=run(['git','rev-parse','HEAD']).stdout.strip()
    require(local_head==expected_prod,
            f'local checked-out HEAD differs from audited production SHA: expected {expected_prod}, found {local_head}; update/re-audit required')
    current_prod=ref_sha('origin',f'refs/heads/{prod}')
    require(current_prod==expected_prod,
            f'production SHA changed: expected {expected_prod}, found {current_prod}; re-audit required')

    print('Checking all 59 branch refs against audited SHA pins...')
    for i,t in enumerate(targets,1):
        current=ref_sha('origin',f"refs/heads/{t['branch']}")
        require(current==t['expected_sha'],
                f"branch changed/missing: {t['branch']} expected {t['expected_sha']} found {current}; stopping")
        # The ancestry-only group must still be a strict ancestor of production.
        if t['group']=='A-ancestry':
            p=run(['git','merge-base','--is-ancestor',t['expected_sha'],expected_prod],check=False)
            require(p.returncode==0,f"ancestry proof changed for {t['branch']}; stopping")
        if not run(['git','cat-file','-e',t['expected_sha']+'^{commit}'],check=False).returncode==0:
            raise RuntimeError(f"commit object not present locally: {t['expected_sha']}; fetch all remote objects and retry")
        print(f'  [{i:02d}/59] verified {t["branch"]}')

    print('Checking protected branch refs still exist...')
    for b in snap['protected_branches']:
        require(ref_sha('origin',f'refs/heads/{b}') is not None,
                f'protected branch missing: {b}; re-audit required')

    # Check GitHub live for new/changed open PRs, without exposing credentials.
    gh=run(['gh','--version'],check=False)
    require(gh.returncode==0,'GitHub CLI (gh) is required for a live open-PR safety check. Install it and run gh auth login.')
    p=run(['gh','api',f'repos/{REPO}/pulls?state=open&per_page=100'])
    open_now=json.loads(p.stdout)
    active_refs=set()
    for pr in open_now:
        active_refs.add(pr.get('head',{}).get('ref'))
        active_refs.add(pr.get('base',{}).get('ref'))
    overlap=sorted({x['branch'] for x in targets}&active_refs)
    require(not overlap,'one or more archival targets now participate in an open PR: '+', '.join(overlap))

    # Render does not expose a credential to this script. The operator must compare the
    # seven services against RENDER-SERVICES.tsv before confirming. This prevents relying
    # on a stale service mapping at archive time.
    if args.archive:
        print('\nRender gate: compare all seven services in RENDER-SERVICES.tsv with the current Render dashboard.')
        print('Confirm that the main service still uses the production branch and the six test services remain suspended on the listed branches.')
        require(input('Type RENDER-MAPPINGS-UNCHANGED to confirm: ').strip()=='RENDER-MAPPINGS-UNCHANGED',
                'Render mapping confirmation not supplied; no tags created or pushed')

    print('\nPreflight passed: 59/59 target refs and 14/14 protected refs verified; no target intersects an open PR.')
    print('No branch deletion is performed by this program.')
    if not args.archive:
        print('Dry-run only. To create and push tags, rerun with --archive.')
        return 0

    confirm=input('\nThis creates 59 annotated Git tags and pushes them atomically. Type ARCHIVE-59-COMMITS to proceed: ').strip()
    require(confirm=='ARCHIVE-59-COMMITS','archive confirmation not supplied; no tags created or pushed')

    to_push=[]
    for t in targets:
        tag=t['tag_name']; sha=t['expected_sha']
        run(['git','check-ref-format',f'refs/tags/{tag}'])
        local=run(['git','show-ref','--verify','--quiet',f'refs/tags/{tag}'],check=False)
        if local.returncode==0:
            typ=run(['git','cat-file','-t',tag]).stdout.strip()
            target=run(['git','rev-parse',f'{tag}^{{}}']).stdout.strip()
            require(typ=='tag' and target==sha,f'local tag collision/mismatch: {tag}; stopping')
        else:
            message=(f"ORBIT X archive snapshot 2026-12-21\n"
                     f"Repository: {REPO}\nOriginal branch: {t['branch']}\n"
                     f"Original commit: {sha}\nVerification: {t['verification']}\n"
                     f"Merged PR: {t.get('merged_pr') or 'none'}\n"
                     f"Production baseline: {expected_prod}\n")
            run(['git','tag','-a',tag,sha,'-m',message])
        remote=remote_tag_state('origin',tag)
        if remote:
            # Annotated tag must have both tag object and peeled commit records.
            peeled=remote.get(f'refs/tags/{tag}^{{}}')
            require(peeled==sha and f'refs/tags/{tag}' in remote,
                    f'remote tag exists but is not the expected annotated tag: {tag}; stopping')
            # Do not overwrite or force-update any existing remote tag.
        else:
            to_push.append(f'refs/tags/{tag}')

    if to_push:
        print(f'Pushing {len(to_push)} new annotated tags atomically...')
        run(['git','push','--atomic','origin',*to_push],capture=False)
    else:
        print('All audited remote tags already exist and point to the expected commits; no push needed.')

    print('Verifying remote annotated tags...')
    for i,t in enumerate(targets,1):
        state=remote_tag_state('origin',t['tag_name'])
        require(state.get(f"refs/tags/{t['tag_name']}^{{}}") == t['expected_sha'],
                f"remote tag verification failed: {t['tag_name']}")
        require(f"refs/tags/{t['tag_name']}" in state,
                f"remote tag is not annotated: {t['tag_name']}")
        print(f'  [{i:02d}/59] verified {t["tag_name"]}')
    report={'repository':REPO,'production_sha':expected_prod,'tag_count':len(targets),
            'remote_verified':True,'branches_deleted':0,
            'tags':[{'tag':x['tag_name'],'branch':x['branch'],'sha':x['expected_sha']} for x in targets]}
    report_path=Path(root)/'.git'/'orbitx-stage5-archive-result.json'
    report_path.write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
    print(f'Archive complete. Verification report: {report_path}')
    print('Branches were NOT deleted. Deletion requires a separate post-archive audit and separate command.')
    return 0

if __name__=='__main__':
    try: sys.exit(main())
    except Exception as e:
        print(f'SAFETY STOP: {e}',file=sys.stderr)
        sys.exit(2)