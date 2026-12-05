#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Plan, install and verify explicitly selected skills from this trusted local checkout."""
import argparse
import json
import shutil
import stat
import sys
from pathlib import Path
from bundle import ROOT, Invalid, checked_file, clean_relative, load_catalog, skill_files, sha

def load_packs(root, known):
    obj = json.loads(checked_file(root / "packs.json"))
    if obj.get("schemaVersion") != 1 or not isinstance(obj.get("packs"), list):
        raise Invalid("Invalid pack catalog")
    result = {}
    for row in obj["packs"]:
        key = row["id"]
        names = row["skills"]
        if (not isinstance(key, str) or not clean_relative([key]) or key in result
                or not isinstance(names, list) or not names or len(set(names)) != len(names)
                or any(n not in known for n in names)):
            raise Invalid("Invalid pack metadata")
        result[key] = names
    return result

def select(root, selectors, pack_ids, all_skills=False):
    version, entries = load_catalog(root)
    known = {row["name"] for row in entries}
    packs = load_packs(root, known)
    if all_skills and (selectors or pack_ids):
        raise Invalid("--all cannot be combined with --skill or --pack")
    chosen = set(known) if all_skills else set()
    for name in selectors:
        if name not in known:
            raise Invalid("Unknown skill: " + name)
        chosen.add(name)
    for key in pack_ids:
        if key not in packs:
            raise Invalid("Unknown pack: " + key)
        chosen.update(packs[key])
    if not chosen:
        raise Invalid("Select at least one --skill, --pack or --all")
    return version, sorted(chosen)

def is_link(path):
    return path.is_symlink() or bool(getattr(path, "is_junction", lambda: False)())

def destination(path, root):
    path = Path(path).expanduser()
    if is_link(path):
        raise Invalid("Destination must not be a symlink or junction")
    if path.exists():
        if not path.is_dir():
            raise Invalid("Destination must be a directory")
        target = path.resolve(strict=True)
    else:
        # Only create the final directory; parent must already exist.
        parent = path.parent.resolve(strict=True)
        if not parent.is_dir() or path.name in ("", ".", ".."):
            raise Invalid("Create the destination parent first")
        target = parent / path.name
    if target == target.parent or target == Path.home().resolve():
        raise Invalid("Select a dedicated skills directory")
    repo = root.resolve()
    if target.is_relative_to(repo) or repo.is_relative_to(target):
        raise Invalid("Destination must be outside the source checkout")
    return target

def source_files(root, names):
    result = {}
    license_data = checked_file(root / "LICENSE")
    notice_data = checked_file(root / "NOTICE")
    for name in names:
        items = skill_files(root, name)
        items.update({"LICENSE": license_data, "NOTICE": notice_data})
        result[name] = items
    return result

def read_installed(base, expected):
    if is_link(base) or not base.is_dir():
        return "conflict"
    # Compare an installed folder without following links. Ignore regular local
    # Python bytecode caches, but never ignore a link or junction.
    directories = {str(Path(p).parent).replace("\\", "/") for p in expected}
    allowed_dirs = set()
    for d in directories:
        pp = Path(d)
        while str(pp) != ".":
            allowed_dirs.add(pp.as_posix())
            pp = pp.parent
    seen = set()
    def walk(p):
        for child in p.iterdir():
            if is_link(child):
                return False
            rel = child.relative_to(base).as_posix()
            if child.is_dir():
                if child.name == "__pycache__":
                    # Ignore generated cache only when it contains plain .pyc files.
                    if any(is_link(c) or not c.is_file() or c.suffix != ".pyc" for c in child.iterdir()):
                        return False
                elif rel not in allowed_dirs or not walk(child):
                    return False
            elif child.is_file():
                if rel not in expected or checked_file(child) != expected[rel]:
                    return False
                seen.add(rel)
            else:
                return False
        return True
    try:
        return "identical" if walk(base) and seen == set(expected) else "conflict"
    except (OSError, Invalid):
        return "conflict"

def prepare(root, dest, selectors, pack_ids):
    version, names = select(root, selectors, pack_ids)
    target = destination(dest, root)
    payload = source_files(root, names)
    rows = []
    # Detect case-insensitive collisions before doing anything, including on Linux.
    existing = {}
    if target.exists():
        if is_link(target) or not target.is_dir():
            raise Invalid("Unsafe destination")
        for item in target.iterdir():
            existing.setdefault(item.name.casefold(), []).append(item.name)
    for name in names:
        collisions = existing.get(name.casefold(), [])
        if collisions and collisions != [name]:
            status = "conflict"
        elif collisions:
            status = read_installed(target / name, payload[name])
        else:
            status = "new"
        rows.append({"skill": name, "status": status, "files": len(payload[name]),
                     "bytes": sum(len(data) for data in payload[name].values()),
                     "fileHashes": {p: sha(data) for p, data in sorted(payload[name].items())}})
    return target, payload, {"schemaVersion": 1, "version": version, "skills": rows,
                            "conflicts": sum(r["status"] == "conflict" for r in rows),
                            "networkCalled": False, "scriptsExecuted": False}

def install(root, dest, selectors, pack_ids, apply=False):
    target, payload, report = prepare(root, dest, selectors, pack_ids)
    report["mode"] = "apply" if apply else "plan"
    report["created"] = []
    if not apply:
        return report
    if report["conflicts"]:
        raise Invalid("Destination contains conflicting skill folders; nothing written")
    created = []
    new_target = False
    try:
        if not target.exists():
            target.mkdir()
            new_target = True
        if is_link(target) or target.resolve(strict=True) != target:
            raise Invalid("Destination changed during installation")
        for row in report["skills"]:
            if row["status"] != "new":
                continue
            name = row["skill"]
            folder = target / name
            folder.mkdir()  # exclusive, never overwrite
            created.append(folder)
            for rel, data in sorted(payload[name].items()):
                path = folder / rel
                path.parent.mkdir(parents=True, exist_ok=True)
                with path.open("xb") as stream:
                    stream.write(data)
            if read_installed(folder, payload[name]) != "identical":
                raise Invalid("Installed file verification failed")
            report["created"].append(name)
        return report
    except (OSError, Invalid):
        # Only remove directories created by this invocation. Trusted, quiescent
        # local destination is required; no concurrent modification guarantee.
        for folder in reversed(created):
            if not is_link(folder):
                shutil.rmtree(folder)
        if new_target:
            target.rmdir()
        raise

def verify(root, dest, selectors, pack_ids):
    _, _, report = prepare(root, dest, selectors, pack_ids)
    report["mode"] = "verify"
    report["allIdentical"] = all(r["status"] == "identical" for r in report["skills"])
    return report

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    for action in ("plan", "apply", "verify"):
        p = sub.add_parser(action)
        p.add_argument("--dest", required=True, type=Path)
        p.add_argument("--skill", action="append", default=[])
        p.add_argument("--pack", action="append", default=[])
        p.add_argument("--all", action="store_true", dest="all_skills")
    args = parser.parse_args()
    try:
        _, names = select(ROOT, args.skill, args.pack, args.all_skills)
        if args.action == "verify":
            report = verify(ROOT, args.dest, names, [])
        else:
            report = install(ROOT, args.dest, names, [], args.action == "apply")
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 1 if (args.action == "verify" and not report["allIdentical"]) or report["conflicts"] else 0
    except (Invalid, OSError, ValueError, KeyError, TypeError) as error:
        print("Installation failed: " + str(error), file=sys.stderr)
        return 1

if __name__ == "__main__":
    sys.exit(main())
