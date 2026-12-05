#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Compare a trusted previous release and stage selected skills in a new folder.

No in-place update, merge, activation, network request or executable skill invocation.
Only use trusted, quiescent source trees and destinations. Hashes are not signatures.
"""
import argparse
import json
import re
import sys
from pathlib import Path

from bundle import ROOT, Invalid, load_catalog, sha
from install import destination, install, is_link, read_installed, select, source_files, verify

def directory(value):
    p = Path(value).expanduser()
    if is_link(p) or not p.is_dir():
        raise Invalid("Expected an existing regular directory")
    return p.resolve(strict=True)

def overlaps(a, b):
    return a.is_relative_to(b) or b.is_relative_to(a)

def version_tuple(value):
    return tuple(int(part) for part in value.split("."))

def file_diff(old, new):
    a, b = set(old), set(new)
    return {
        "added": sorted(b - a),
        "removed": sorted(a - b),
        "changed": sorted(p for p in a & b if old[p] != new[p]),
    }

def hashes(files):
    return {p: sha(data) for p, data in sorted(files.items())}

def plan_hash(value):
    return sha(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8"))

def prepare_migration(root, previous_source, installed, dest, selectors=(), pack_ids=(), all_skills=False):
    current = directory(root)
    previous = directory(previous_source)
    original = directory(installed)
    target = destination(dest, current)
    roots = [current, previous, original, target]
    for i, a in enumerate(roots):
        if any(overlaps(a, b) for b in roots[i+1:]):
            raise Invalid("Source trees, installed directory and new staging directory must be separate")
    if target.exists() or is_link(target):
        raise Invalid("Staging destination must be a new directory")
    if any(p.name.casefold() == target.name.casefold() for p in target.parent.iterdir()):
        raise Invalid("Staging destination name collides with an existing entry")
    old_version, old_catalog = load_catalog(previous)
    new_version, names = select(current, selectors, pack_ids, all_skills)
    if version_tuple(new_version) <= version_tuple(old_version):
        raise Invalid("The current source version must be newer than the previous source version")
    old_names = {row["name"] for row in old_catalog}
    _, new_catalog = load_catalog(current)
    new_names = {row["name"] for row in new_catalog}
    old_payload = source_files(previous, sorted(set(names) & old_names))
    new_payload = source_files(current, names)
    existing = {}
    for item in original.iterdir():
        existing.setdefault(item.name.casefold(), []).append(item.name)
    rows = []
    for name in names:
        baseline = old_payload.get(name)
        latest = new_payload[name]
        aliases = existing.get(name.casefold(), [])
        if aliases and aliases != [name]:
            state = "conflict"
        elif not aliases:
            state = "not-installed" if baseline is not None else "new-skill"
        elif read_installed(original / name, latest) == "identical":
            state = "unchanged" if baseline == latest else "already-current"
        elif baseline is not None and read_installed(original / name, baseline) == "identical":
            state = "upgrade-available"
        else:
            state = "conflict"
        rows.append({
            "skill": name, "state": state,
            "changesFromPreviousSource": file_diff(baseline or {}, latest),
            "previousFileHashes": hashes(baseline) if baseline is not None else None,
            "newFileHashes": hashes(latest),
        })
    omitted = sorted(name for name in (old_names | new_names) - set(names)
                     if name.casefold() in existing)
    other = sum(len(items) for folded, items in existing.items()
                if folded not in {n.casefold() for n in old_names | new_names})
    result = {
        "schemaVersion": 1, "previousVersion": old_version, "version": new_version,
        "skills": rows, "conflicts": sum(r["state"] == "conflict" for r in rows),
        "recognizedInstalledSkillsNotSelected": omitted,
        "otherTopLevelEntriesNotCopied": other,
        "oldInstalledDirectoryModified": False, "activationPerformed": False,
        "networkCalled": False, "scriptsExecuted": False, "sourceAuthenticityVerified": False,
    }
    # Bind the exact source trees, prior installation, destination, selection,
    # selected-file hashes and classifications. No secret file contents in output.
    result["planHash"] = plan_hash({
        "paths": [str(p) for p in roots],
        "report": result,
    })
    return target, names, result

def stage_migration(root, previous_source, installed, dest, selectors=(), pack_ids=(), all_skills=False, expected_hash=None):
    if not isinstance(expected_hash, str) or not re.fullmatch(r"[0-9a-f]{64}", expected_hash):
        raise Invalid("Provide the reviewed planHash with --plan-hash")
    target, names, report = prepare_migration(root, previous_source, installed, dest, selectors, pack_ids, all_skills)
    if report["planHash"] != expected_hash:
        raise Invalid("Migration plan changed; review a fresh plan")
    if report["conflicts"]:
        raise Invalid("Selected skills contain local changes or unknown files; nothing written")
    if target.exists() or is_link(target):
        raise Invalid("Staging destination must remain new")
    result = install(directory(root), target, names, [], True)
    if set(result["created"]) != set(names):
        raise Invalid("Staging did not create the complete selection")
    verified = verify(directory(root), target, names, [])
    if not verified["allIdentical"]:
        raise Invalid("Staged installation verification failed")
    return {**report, "mode": "stage", "staged": result["created"],
            "stagedFilesMatchCurrentSource": True}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    for action in ("plan", "stage"):
        p = sub.add_parser(action)
        p.add_argument("--previous-source", type=Path, required=True)
        p.add_argument("--installed", type=Path, required=True)
        p.add_argument("--dest", type=Path, required=True)
        p.add_argument("--skill", action="append", default=[])
        p.add_argument("--pack", action="append", default=[])
        p.add_argument("--all", dest="all_skills", action="store_true")
        if action == "stage":
            p.add_argument("--plan-hash", required=True)
    args = parser.parse_args()
    common = (ROOT, args.previous_source, args.installed, args.dest, args.skill, args.pack, args.all_skills)
    try:
        if args.action == "plan":
            _, _, result = prepare_migration(*common)
            result["mode"] = "plan"
        else:
            result = stage_migration(*common, expected_hash=args.plan_hash)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 1 if result["conflicts"] else 0
    except (Invalid, OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        print("Migration failed: " + str(error), file=sys.stderr)
        return 1

if __name__ == "__main__":
    sys.exit(main())
