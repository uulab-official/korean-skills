#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Prepare and verify a release candidate from an exact, successful CI build.

This tool does not sign, publish, fetch credentials, or contact GitHub.
The CI workflow supplies its observed run/job metadata and creates provenance.
"""
import argparse
import json
import re
import shutil
import sys
import tempfile
from pathlib import Path

import bundle

ROOT = Path(__file__).resolve().parents[1]
REPO = "uulab-official/korean-skills"
WORKFLOW = ".github/workflows/ci.yml"
RECEIPT = "release-evidence.json"
VERIFIER = "verify-bundle.py"
PROOF = "provenance.sigstore.jsonl"
REQUIRED_JOBS = {
    *(f"test ({os}, {node})" for os in ("ubuntu-latest", "macos-latest", "windows-latest") for node in ("22", "24")),
    *(f"hwpx ({os})" for os in ("ubuntu-latest", "macos-latest", "windows-latest")),
    "browser", "bundle", "production_site"
}
Invalid = bundle.Invalid

def read_json(path):
    return json.loads(bundle.checked_file(path))

def request(root=ROOT, require_match=True):
    path = root / 'release-request.json'
    if not require_match and not path.exists():
        return None
    row = read_json(path)
    version, _ = bundle.load_catalog(root)
    if not isinstance(row, dict) or not isinstance(row.get("version"), str) or not bundle.VERSION.fullmatch(row["version"]) or row != {"schemaVersion": 1, "version": row["version"], "channel": "preview", "action": "draft", "repository": REPO}:
        raise Invalid("Malformed preview draft request")
    if row["version"] != version and not require_match:
        return None
    if row["version"] != version:
        raise Invalid("No matching explicit preview draft request")
    if read_json(root / "package.json").get("version") != version:
        raise Invalid("Package and catalog version mismatch")
    return row

def validate_ci(run, jobs, commit, run_id, attempt, in_progress=False):
    if not isinstance(commit, str) or not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise Invalid("Exact source commit required")
    if type(run_id) is not int or run_id < 1 or type(attempt) is not int or attempt < 1:
        raise Invalid("Invalid CI run or attempt")
    if (run.get("id") != run_id or run.get("run_attempt") != attempt
            or run.get("head_sha") != commit or run.get("head_branch") != "main"
            or run.get("event") != "push" or str(run.get("path", "")).split("@")[0] != WORKFLOW
            or run.get("repository", {}).get("full_name") != REPO
            or run.get("head_repository", {}).get("full_name") != REPO):
        raise Invalid("CI metadata does not match the exact main push")
    # During the dedicated final CI job the parent run is still in progress.
    # In manual recovery require a completed successful run.
    if in_progress:
        if run.get("status") not in ("in_progress", "completed") or (
                run.get("status") == "completed" and run.get("conclusion") != "success"):
            raise Invalid("Unexpected CI run state")
    elif run.get("status") != "completed" or run.get("conclusion") != "success":
        raise Invalid("CI run is not completed successfully")
    if not isinstance(jobs, list) or len(jobs) > 100:
        raise Invalid("Invalid CI job list")
    seen, rows = set(), []
    for job in jobs:
        name = job.get("name")
        if name not in REQUIRED_JOBS:
            continue
        if name in seen:
            raise Invalid("Duplicate required CI job")
        seen.add(name)
        jid = job.get("id")
        if (type(jid) is not int or jid < 1 or job.get("run_id") != run_id
                or job.get("run_attempt") != attempt or job.get("head_sha") != commit
                or job.get("status") != "completed" or job.get("conclusion") != "success"):
            raise Invalid("Required CI job not successful for the exact run: " + name)
        rows.append({"name": name, "id": jid, "conclusion": "success"})
    if seen != REQUIRED_JOBS or len({r["id"] for r in rows}) != len(rows):
        raise Invalid("Required CI job coverage mismatch")
    return sorted(rows, key=lambda r: r["name"])

def bytes_of(path):
    if bundle.is_link(path) or not path.is_file():
        raise Invalid("Expected a regular release asset")
    if path.stat().st_size > bundle.MAX_ARCHIVE:
        raise Invalid("Release asset exceeds limit")
    with path.open("rb") as stream:
        raw = stream.read(bundle.MAX_ARCHIVE + 1)
    if len(raw) > bundle.MAX_ARCHIVE:
        raise Invalid("Release asset exceeds limit")
    return raw

def metadata(name, data):
    return {"name": name, "bytes": len(data), "sha256": bundle.sha(data)}

def same_files(left, right):
    a, b = {p.name for p in left.iterdir()}, {p.name for p in right.iterdir()}
    if a != b or len(a) > bundle.MAX_SKILLS + 10:
        raise Invalid("Rebuilt artifact file set differs")
    for name in sorted(a):
        if bytes_of(left / name) != bytes_of(right / name):
            raise Invalid("Rebuilt artifact bytes differ: " + name)

def prepare(root, ci_bundles, out, run, jobs, commit, run_id, attempt, in_progress=False):
    root, ci_bundles, out = Path(root), Path(ci_bundles), Path(out)
    req = request(root)
    observed = validate_ci(run, jobs, commit, run_id, attempt, in_progress)
    if bundle.is_link(out) or out.exists():
        raise Invalid("Choose a new release staging directory")
    verified = bundle.verify(ci_bundles)
    if verified["version"] != req["version"]:
        raise Invalid("CI bundle version differs from request")
    with tempfile.TemporaryDirectory() as tmp:
        rebuilt = Path(tmp) / "rebuilt"
        bundle.build(root, rebuilt)
        bundle.verify(rebuilt)
        same_files(ci_bundles, rebuilt)
        payload = {p.name: bytes_of(p) for p in sorted(rebuilt.iterdir())}
    payload[VERIFIER] = bundle.checked_file(root / "scripts/bundle.py")
    evidence = {
        "schemaVersion": 1, "repository": REPO, "version": req["version"],
        "channel": "preview", "sourceCommit": commit, "sourceRef": "refs/heads/main",
        "workflow": WORKFLOW, "ciRunId": run_id, "ciRunAttempt": attempt,
        "requiredJobs": observed, "bundleRebuildMatched": True,
        "skills": verified["skills"], "archives": verified["archives"],
        "assets": [metadata(name, raw) for name, raw in sorted(payload.items())],
        "assessmentBasis": "CI metadata supplied to release builder",
        "publisherAuthenticationPerformedByThisTool": False,
        "liveApiTestsVerified": False, "modelEvaluationsVerified": False,
        "domainExpertReviewVerified": False, "productionHostingVerified": False,
    }
    payload[RECEIPT] = (json.dumps(evidence, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    out.mkdir()
    try:
        for name, raw in sorted(payload.items()):
            with (out / name).open("xb") as f:
                f.write(raw)
        verify_assets(out)
    except (OSError, ValueError, KeyError, TypeError):
        shutil.rmtree(out)
        raise
    return evidence

def verify_assets(path):
    path = Path(path)
    if bundle.is_link(path) or not path.is_dir():
        raise Invalid("Invalid release directory")
    receipt = read_json(path / RECEIPT)
    if (receipt.get("schemaVersion") != 1 or receipt.get("repository") != REPO
            or receipt.get("channel") != "preview"
            or receipt.get("bundleRebuildMatched") is not True
            or receipt.get("sourceRef") != "refs/heads/main"
            or receipt.get("workflow") != WORKFLOW
            or not re.fullmatch(r"[0-9a-f]{40}", receipt.get("sourceCommit", ""))
            or any(receipt.get(k) is not False for k in (
                "publisherAuthenticationPerformedByThisTool", "liveApiTestsVerified",
                "modelEvaluationsVerified", "domainExpertReviewVerified", "productionHostingVerified"))):
        raise Invalid("Invalid release evidence metadata")
    run_id, attempt, jobs = receipt.get("ciRunId"), receipt.get("ciRunAttempt"), receipt.get("requiredJobs")
    if type(run_id) is not int or run_id < 1 or type(attempt) is not int or attempt < 1 or not isinstance(jobs, list) or len(jobs) != len(REQUIRED_JOBS):
        raise Invalid("Invalid recorded CI coverage")
    if ({j.get("name") for j in jobs} != REQUIRED_JOBS or len({j.get("id") for j in jobs}) != len(jobs)
            or any(type(j.get("id")) is not int or j["id"] < 1 or j.get("conclusion") != "success" or set(j) != {"name", "id", "conclusion"} for j in jobs)):
        raise Invalid("Invalid recorded CI jobs")
    version, rows = receipt.get("version"), receipt.get("assets")
    if not isinstance(version, str) or not bundle.VERSION.fullmatch(version) or not isinstance(rows, list) or len(rows) > bundle.MAX_SKILLS + 5:
        raise Invalid("Invalid release evidence asset list")
    names, payload = set(), {}
    total = 0
    aggregate = "korean-skills-v" + version + ".zip"
    for row in rows:
        name = row.get("name")
        if not isinstance(name, str) or name in names:
            raise Invalid("Invalid or duplicate release asset")
        if name not in (aggregate, "manifest.json", "SHA256SUMS.txt", VERIFIER) and not (
                name.endswith(".zip") and bundle.NAME.fullmatch(name[:-4])):
            raise Invalid("Unexpected release asset")
        names.add(name)
        raw = bytes_of(path / name)
        total += len(raw)
        if total > bundle.MAX_RELEASE_BYTES + bundle.MAX_FILE:
            raise Invalid("Release assets exceed limit")
        if row != metadata(name, raw):
            raise Invalid("Release asset digest or size mismatch: " + name)
        payload[name] = raw
    if not {aggregate, "manifest.json", "SHA256SUMS.txt", VERIFIER}.issubset(names):
        raise Invalid("Incomplete release asset set")
    actual = {p.name for p in path.iterdir()}
    # The Sigstore bundle is external proof. This Python tool never authenticates it.
    if actual not in (names | {RECEIPT}, names | {RECEIPT, PROOF}):
        raise Invalid("Unexpected or missing release file")
    if PROOF in actual:
        bytes_of(path / PROOF)
    with tempfile.TemporaryDirectory() as tmp:
        dest = Path(tmp)
        for name, raw in payload.items():
            if name != VERIFIER:
                (dest / name).write_bytes(raw)
        verified = bundle.verify(dest)
    if (verified["version"] != version or verified["skills"] != receipt.get("skills")
            or verified["archives"] != receipt.get("archives")):
        raise Invalid("Release evidence and bundle coverage differ")
    return {"version": version, "assetsVerified": len(names), "integrityVerified": True,
            "publisherAuthenticationPerformedByThisTool": False, "proofFilePresent": PROOF in actual}

def main():
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest="action", required=True)
    a = sub.add_parser("prepare")
    a.add_argument("--ci-bundles", required=True, type=Path)
    a.add_argument("--out", required=True, type=Path)
    a.add_argument("--run-json", required=True, type=Path)
    a.add_argument("--jobs-json", required=True, type=Path)
    a.add_argument("--commit", required=True)
    a.add_argument("--run-id", required=True, type=int)
    a.add_argument("--attempt", required=True, type=int)
    a.add_argument("--in-progress", action="store_true")
    b = sub.add_parser("verify")
    b.add_argument("--dir", required=True, type=Path)
    c = sub.add_parser("compare")
    c.add_argument("--expected", required=True, type=Path)
    c.add_argument("--actual", required=True, type=Path)
    args = p.parse_args()
    try:
        if args.action == "prepare":
            jobs = read_json(args.jobs_json)
            result = prepare(ROOT, args.ci_bundles, args.out, read_json(args.run_json), jobs["jobs"],
                             args.commit, args.run_id, args.attempt, args.in_progress)
        elif args.action == "verify":
            result = verify_assets(args.dir)
        else:
            same_files(args.expected, args.actual)
            result = {"byteIdentical": True, **verify_assets(args.actual)}
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0
    except (Invalid, OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        print("Release candidate operation failed: " + str(error), file=sys.stderr)
        return 1

if __name__ == "__main__":
    sys.exit(main())
