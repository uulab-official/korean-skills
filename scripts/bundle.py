#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Deterministic, offline Agent Skills ZIP bundles with SHA-256 integrity manifests."""
import argparse
import hashlib
import io
import json
import os
import re
import shutil
import stat
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NAME = re.compile(r"kr-[a-z0-9]+(?:-[a-z0-9]+)*\Z")
VERSION = re.compile(r"[0-9]+\.[0-9]+\.[0-9]+\Z")
SEGMENT = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]*\Z")
ALLOWED = {".md", ".mjs", ".js", ".json", ".py", ".txt", ".yaml", ".yml"}
DIRECTORIES = {"scripts", "references", "assets"}
MAX_FILE = 2 * 1024 * 1024
MAX_TOTAL = 32 * 1024 * 1024
MAX_ENTRIES = 10000
MAX_ARCHIVE = MAX_TOTAL + 4 * 1024 * 1024
MAX_RELEASE_BYTES = 2 * MAX_ARCHIVE + 8 * 1024 * 1024
MAX_SKILLS = 1000
WINDOWS_DEVICE = re.compile(r"(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?\Z", re.I)
EPOCH = (2026, 1, 1, 0, 0, 0)
RUNTIME_FILES = ["scripts/ks.mjs","scripts/holiday-business-days.mjs","scripts/law-search-review.mjs","scripts/business-status-review.mjs","examples/business/status-review.json","docs/business-status-review.md","examples/law/search-review.json","docs/law-search-review.md","examples/calendar/holiday-business-days.json","docs/holiday-business-days.md","scripts/search.mjs","scripts/workflows.mjs","scripts/validate.mjs","scripts/mcp.mjs","scripts/mcp-tools.mjs","scripts/mcp-schemas.mjs","scripts/skill-contracts.mjs","scripts/workflow-planner.mjs","scripts/reviewed-workflow.mjs","scripts/workflow-receipt.mjs","scripts/workflow-bindings.mjs","examples/plans/bound-quotation.json","docs/reviewed-workflow.md","docs/workflow-planner.md","examples/plans/seller-review.json","examples/plans/explicit.json","docs/skill-contracts.md","docs/workflows.md","examples/workflows/seller-review.json","examples/workflows/seller-portfolio.json","examples/reports/seller-portfolio.json","examples/workflows/seller-sensitivity.json","examples/reports/seller-sensitivity.json","examples/workflows/seller-goals.json","examples/reports/seller-goals.json","examples/workflows/launch-review.json","examples/workflows/pii-access-review.json","docs/mcp.md","apps/website/index.html","apps/website/tools.html","apps/website/tools.css","apps/website/tools-engine.js","apps/website/tools-ui.js","apps/website/README.md","docs/web-tools.md","scripts/reports.mjs","scripts/report-io.mjs","examples/reports/seller-review.json","examples/reports/launch-review.json","examples/reports/calendar-review.json","docs/reports.md","scripts/evaluate.mjs","evals/cases.json","evals/README.md","tests/fixtures/helpers.json","tests/fixtures/v02.json","tests/fixtures/v03.json","tests/fixtures/v07.json","docs/evaluation.md","docs/routing.md","evals/retrieval.json","tests/fixtures/v12.json","docs/hr-tax-tools.md","scripts/hr-tax-reports.mjs","scripts/vat-document-review.mjs","scripts/cash-ledger-review.mjs","scripts/tax-csv-import.mjs","examples/import/tax-csv.json","docs/tax-csv-import.md","examples/reports/tax-cash-review.json","examples/reports/tax-vat-review.json","scripts/payroll-review.mjs","scripts/attendance-review.mjs","examples/reports/hr-attendance-review.json","examples/reports/hr-payroll-review.json","examples/reports/hr-review.json","examples/reports/tax-prep-review.json","examples/reports/pii-access-review.json","docs/hr-tax-reports.md","scripts/bundle.py","scripts/install.py","scripts/migrate.py","docs/install.md","docs/migration.md","docs/unpacking.md","scripts/json-boundary.mjs","docs/runtime-safety.md","scripts/client-setup.mjs","docs/client-setup.md"]

class Invalid(ValueError):
    pass

def sha(data):
    return hashlib.sha256(data).hexdigest()

def is_link(path):
    return path.is_symlink() or bool(getattr(path, 'is_junction', lambda: False)())

def checked_file(path):
    if is_link(path) or not path.is_file():
        raise Invalid("Non-regular or symbolic link in bundle input")
    with path.open("rb") as f:
        data = f.read(MAX_FILE + 1)
    if len(data) > MAX_FILE:
        raise Invalid("Bundle input exceeds per-file limit")
    # Ensure identical bytes on CRLF-configured worktrees for supported text files.
    try:
        return data.decode("utf-8").replace("\r\n", "\n").encode("utf-8")
    except UnicodeError:
        raise Invalid("Only UTF-8 text bundle inputs are supported") from None

def clean_relative(parts):
    return (bool(parts) and len(parts) <= 12 and sum(map(len, parts)) + len(parts) - 1 <= 240 and all(
        isinstance(p, str) and len(p) <= 100 and SEGMENT.fullmatch(p)
        and not p.endswith(".") and not WINDOWS_DEVICE.fullmatch(p)
        and p not in (".", "..")
        and not re.search(r"(?:^|[._-])(?:secrets?|credentials?|password|passwd|private[-_]?key|tokens?|service[-_]?account)(?:[._-]|$)", p, re.I)
        for p in parts))

def load_catalog(root):
    cat = json.loads(checked_file(root / "catalog.json"))
    version = cat.get("version")
    skills = cat.get("skills")
    if not isinstance(version, str) or not VERSION.fullmatch(version) or not isinstance(skills, list) or not 1 <= len(skills) <= MAX_SKILLS:
        raise Invalid("Invalid catalog")
    names = []
    for row in skills:
        name = row.get("name")
        if not isinstance(name, str) or not NAME.fullmatch(name) or len(name) > 64:
            raise Invalid("Invalid skill name")
        names.append(name)
    if len(set(names)) != len(names):
        raise Invalid("Duplicate skills")
    return version, skills

def skill_files(root, name):
    base = root / "skills" / name
    if is_link(base) or not base.is_dir():
        raise Invalid("Invalid skill directory")
    result = {"SKILL.md": checked_file(base / "SKILL.md")}
    # An extracted aggregate already contains the per-skill license files.
    # Only accept a complete pair matching the trusted root license and notice.
    legal_files = ("LICENSE", "NOTICE")
    if any((base / p).exists() or (base / p).is_symlink() for p in legal_files):
        for p in legal_files:
            if checked_file(base / p) != checked_file(root / p):
                raise Invalid("Skill license mismatch: " + name)
    for item in sorted(base.iterdir(), key=lambda p: p.name):
        if item.name in ("SKILL.md", "LICENSE", "NOTICE"):
            continue
        if item.name not in DIRECTORIES:
            raise Invalid("Unexpected skill root entry: " + name)
        if is_link(item) or not item.is_dir():
            raise Invalid("Invalid skill asset directory")
        for current, dirs, names in os.walk(item, followlinks=False):
            here = Path(current)
            # Ignore Python bytecode generated by local/CI tests; never package it.
            if "__pycache__" in dirs:
                if is_link(here / "__pycache__"):
                    raise Invalid("Unsafe cache directory")
                dirs.remove("__pycache__")
            for d in sorted(dirs):
                child = here / d
                if is_link(child) or not clean_relative(child.relative_to(base).parts):
                    raise Invalid("Unsafe directory in skill: " + name)
            for n in sorted(names):
                child = here / n
                relative = child.relative_to(base)
                if not clean_relative(relative.parts) or child.suffix.lower() not in ALLOWED:
                    raise Invalid("Unsupported skill file: " + name)
                result[relative.as_posix()] = checked_file(child)
                if len(result) > MAX_ENTRIES:
                    raise Invalid("Too many bundle inputs")
    if len({k.casefold() for k in result}) != len(result):
        raise Invalid("Case-insensitive path collision")
    return result


def validate_paths(names):
    """Reject case-insensitive file and directory collisions before any write."""
    files, directories = set(), {}
    for name in names:
        parts = name.split("/")
        if not clean_relative(parts):
            raise Invalid("Unsafe archive path")
        folded = name.casefold()
        if folded in files:
            raise Invalid("Duplicate or case-insensitive file collision")
        files.add(folded)
        for end in range(1, len(parts)):
            prefix = "/".join(parts[:end])
            key = prefix.casefold()
            if key in directories and directories[key] != prefix:
                raise Invalid("Case-insensitive directory collision")
            directories[key] = prefix
    if files & directories.keys():
        raise Invalid("File/directory path collision")

def read_archive(path):
    if is_link(path) or not path.is_file():
        raise Invalid("Archive must be a regular file")
    with path.open("rb") as stream:
        data = stream.read(MAX_ARCHIVE + 1)
    if len(data) > MAX_ARCHIVE:
        raise Invalid("Archive exceeds size limit")
    return data

def read_zip(data):
    if len(data) > MAX_ARCHIVE:
        raise Invalid("Archive exceeds size limit")
    entries = {}
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        infos = z.infolist()
        if not 1 <= len(infos) <= MAX_ENTRIES:
            raise Invalid("Invalid archive entry count")
        validate_paths([i.filename for i in infos])
        if sum(i.file_size for i in infos) > MAX_TOTAL:
            raise Invalid("Archive exceeds expanded size limit")
        for i in infos:
            if (i.orig_filename != i.filename or i.is_dir() or i.create_system != 3
                    or not stat.S_ISREG(i.external_attr >> 16)
                    or i.compress_type != zipfile.ZIP_STORED
                    or i.flag_bits & ~0x800
                    or i.file_size != i.compress_size
                    or not 0 <= i.file_size <= MAX_FILE):
                raise Invalid("Unsupported or unsafe ZIP entry")
            with z.open(i) as stream:
                raw = stream.read(MAX_FILE + 1)
            if len(raw) != i.file_size:
                raise Invalid("ZIP entry size mismatch")
            # Only UTF-8 source text; no hidden NUL bytes or binary payload.
            try:
                raw.decode("utf-8")
            except UnicodeError:
                raise Invalid("ZIP entry is not UTF-8 text") from None
            if b"\x00" in raw:
                raise Invalid("NUL bytes in text entry")
            entries[i.filename] = raw
    return entries

def validate_skill_content(name, entries, root_legal=None):
    if not NAME.fullmatch(name) or len(name) > 64:
        raise Invalid("Invalid skill root")
    if not {"SKILL.md", "LICENSE", "NOTICE"}.issubset(entries):
        raise Invalid("Incomplete skill archive")
    for path in entries:
        parts = path.split("/")
        if len(parts) == 1:
            if path not in {"SKILL.md", "LICENSE", "NOTICE"}:
                raise Invalid("Unexpected skill root file")
        elif parts[0] not in DIRECTORIES or Path(path).suffix.lower() not in ALLOWED:
            raise Invalid("Unexpected skill asset")
    doc = entries["SKILL.md"].decode("utf-8")
    front = re.match(r"\A---\n(.*?)\n---\n", doc, re.S)
    if not front or front.group(1).splitlines().count("name: " + name) != 1:
        raise Invalid("Skill frontmatter name mismatch")
    if root_legal is not None and any(entries[p] != root_legal[p] for p in ("LICENSE", "NOTICE")):
        raise Invalid("Skill license or notice differs from aggregate")

def validate_archive(data):
    entries = read_zip(data)
    if "catalog.json" not in entries:
        roots = {p.split("/")[0] for p in entries}
        if len(roots) != 1 or any("/" not in p for p in entries):
            raise Invalid("Expected one standalone skill folder")
        name = next(iter(roots))
        content = {p[len(name)+1:]: raw for p, raw in entries.items()}
        validate_skill_content(name, content)
        return {"kind": "skill", "version": None, "skills": [name]}, entries

    root_files = {"catalog.json", "packs.json", "README.md", "LICENSE", "NOTICE"} | set(RUNTIME_FILES)
    if not root_files.issubset(entries):
        raise Invalid("Aggregate archive lacks required runtime files; use the matching release verifier")
    catalog = json.loads(entries["catalog.json"])
    version, rows = catalog.get("version"), catalog.get("skills")
    if not isinstance(version, str) or not VERSION.fullmatch(version) or not isinstance(rows, list) or not 1 <= len(rows) <= MAX_SKILLS:
        raise Invalid("Invalid aggregate catalog")
    skills = {}
    for row in rows:
        name = row.get("name")
        if not isinstance(name, str) or not NAME.fullmatch(name) or len(name) > 64 or name in skills:
            raise Invalid("Invalid or duplicate catalog skill")
        skills[name] = {}
    for path, raw in entries.items():
        if path in root_files:
            continue
        parts = path.split("/", 2)
        if len(parts) != 3 or parts[0] != "skills" or parts[1] not in skills:
            raise Invalid("Unexpected aggregate archive entry")
        skills[parts[1]][parts[2]] = raw
    legal = {p: entries[p] for p in ("LICENSE", "NOTICE")}
    for row in rows:
        name = row["name"]
        content = skills[name]
        validate_skill_content(name, content, legal)
        status = row.get("status")
        if status not in ("helper-preview", "workflow-preview"):
            raise Invalid("Invalid skill status")
        if status == "helper-preview" and (row.get("helper") != "scripts/run.mjs" or not {"scripts/run.mjs", "assets/example.json"}.issubset(content)):
            raise Invalid("Missing helper runtime")
        if status == "workflow-preview" and row.get("helper"):
            raise Invalid("Unexpected helper metadata")
        if row.get("adapter"):
            adapter = row["adapter"]
            script = adapter.get("script")
            if not isinstance(script, str) or not re.fullmatch(r"scripts/[a-z-]+\.mjs", script) or script not in content:
                raise Invalid("Missing official adapter runtime")
    packs = json.loads(entries["packs.json"])
    if packs.get("schemaVersion") != 1 or not isinstance(packs.get("packs"), list) or not packs["packs"]:
        raise Invalid("Invalid pack catalog")
    seen = set()
    for p in packs["packs"]:
        key, names = p.get("id"), p.get("skills")
        if (not isinstance(key, str) or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", key)
                or key in seen or not isinstance(names, list) or not names
                or len(set(names)) != len(names) or any(n not in skills for n in names)):
            raise Invalid("Invalid pack membership")
        seen.add(key)
    return {"kind": "aggregate", "version": version, "skills": sorted(skills)}, entries

def inspect_archive(path, expected_sha):
    """Require an explicitly supplied digest obtained from a trusted channel."""
    if not isinstance(expected_sha, str) or not re.fullmatch(r"[0-9a-fA-F]{64}", expected_sha):
        raise Invalid("Expected SHA-256 must be 64 hexadecimal characters")
    data = read_archive(Path(path))
    actual = sha(data)
    if actual != expected_sha.lower():
        raise Invalid("Archive SHA-256 mismatch")
    metadata, entries = validate_archive(data)
    result = {
        **metadata, "archiveSha256": actual, "archiveBytes": len(data),
        "files": [{"path": p, "bytes": len(raw), "sha256": sha(raw)} for p, raw in sorted(entries.items())],
        "expandedBytes": sum(map(len, entries.values())), "integrityVerified": True,
        "authenticityVerified": False, "networkCalled": False, "scriptsExecuted": False,
    }
    return result, entries

def extract_archive(path, expected_sha, dest):
    report, entries = inspect_archive(path, expected_sha)
    requested = Path(dest).expanduser()
    if requested.name in ("", ".", "..") or not clean_relative([requested.name]):
        raise Invalid("Choose a new regular destination name")
    parent = requested.parent.resolve(strict=True)
    if not parent.is_dir():
        raise Invalid("Destination parent must exist")
    target = parent / requested.name
    if is_link(target) or target.exists() or any(p.name.casefold() == target.name.casefold() for p in parent.iterdir()):
        raise Invalid("Destination already exists or collides")
    # Only a trusted quiescent local directory is supported.
    # Do not extractall(): write the already validated, bounded snapshot.
    target.mkdir(mode=0o700)
    try:
        for name, raw in sorted(entries.items()):
            file = target.joinpath(*name.split("/"))
            file.parent.mkdir(parents=True, exist_ok=True)
            with file.open("xb") as stream:
                stream.write(raw)
            if file.read_bytes() != raw:
                raise Invalid("Extracted file verification failed")
    except (OSError, Invalid):
        if not is_link(target):
            shutil.rmtree(target)
        raise
    return {**report, "extracted": True, "extractedFiles": len(entries)}

def zip_bytes(entries):
    if len(entries) > MAX_ENTRIES or sum(map(len, entries.values())) > MAX_TOTAL:
        raise Invalid("Archive input exceeds limits")
    validate_paths(entries)
    if any(len(data) > MAX_FILE for data in entries.values()):
        raise Invalid('Archive input exceeds per-file limit')
    target = io.BytesIO()
    with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_STORED) as archive:
        for name, data in sorted(entries.items()):
            if not clean_relative(name.split("/")):
                raise Invalid("Unsafe archive entry")
            info = zipfile.ZipInfo(name, date_time=EPOCH)
            info.compress_type = zipfile.ZIP_STORED
            info.create_system = 3
            info.external_attr = (stat.S_IFREG | 0o644) << 16
            archive.writestr(info, data)
    return target.getvalue()

def build(root, out):
    version, skills = load_catalog(root)
    if out.exists() or out.is_symlink():
        raise Invalid("Output directory already exists; choose a new directory")
    if out.resolve().is_relative_to((root / "skills").resolve()):
        raise Invalid("Do not write bundles inside skills")
    license_data, notice = checked_file(root / "LICENSE"), checked_file(root / "NOTICE")
    archives = {}
    combined = {
        "catalog.json": checked_file(root / "catalog.json"),
        "packs.json": checked_file(root / "packs.json"),
        "LICENSE": license_data,
        "NOTICE": notice,
        "README.md": (
            "# Korean Skills v" + version + " preview\n\n"
            "Each directory under skills/ is independently installable. "
            "Review SKILL.md and scripts before copying a skill into an approved Agent Skills location. "
            "Node.js 22+ helpers and Python 3.11+ HWPX adapter are provided where documented. "
            "No client compatibility or legal certification is implied. "
            "Run node scripts/ks.mjs list for the local CLI, or register node scripts/mcp.mjs with a compatible stdio MCP client.\n"
            "For offline installation run python scripts/install.py plan --dest /path/to/skills --pack app-launch.\n"
            "See docs/install.md, docs/migration.md, docs/unpacking.md, docs/mcp.md and https://github.com/uulab-official/korean-skills for source and limitations.\n"
        ).encode()
    }
    for path in RUNTIME_FILES:
        combined[path] = checked_file(root / path)
    for skill in sorted(skills, key=lambda row: row["name"]):
        name = skill["name"]
        content = skill_files(root, name)
        content.update({"LICENSE": license_data, "NOTICE": notice})
        standalone = {name + "/" + key: data for key, data in content.items()}
        archives[name + ".zip"] = (zip_bytes(standalone), name)
        for key, data in content.items():
            combined["skills/" + name + "/" + key] = data
    all_name = "korean-skills-v" + version + ".zip"
    archives[all_name] = (zip_bytes(combined), None)
    manifest = {
        "schemaVersion": 1, "version": version, "skillCount": len(skills),
        "archives": [{"file": name, "skill": skill, "bytes": len(data), "sha256": sha(data)}
                     for name, (data, skill) in sorted(archives.items())]
    }
    out.mkdir(parents=True, exist_ok=False)
    for name, (data, _) in archives.items():
        (out / name).write_bytes(data)
    (out / "manifest.json").write_bytes((json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    (out / "SHA256SUMS.txt").write_bytes("".join(
        row["sha256"] + "  " + row["file"] + "\n" for row in manifest["archives"]
    ).encode("ascii"))
    return manifest

def verify(out):
    if is_link(out) or not out.is_dir():
        raise Invalid("Invalid bundle directory")
    manifest = json.loads(checked_file(out / "manifest.json"))
    version, rows = manifest.get("version"), manifest.get("archives")
    if (manifest.get("schemaVersion") != 1 or not isinstance(version, str)
            or not VERSION.fullmatch(version) or not isinstance(rows, list)
            or not 2 <= len(rows) <= MAX_SKILLS + 1):
        raise Invalid("Invalid manifest")
    expected_all = "korean-skills-v" + version + ".zip"
    names, standalone = set(), {}
    aggregate = None
    total = 0
    for row in rows:
        name, skill = row.get("file"), row.get("skill")
        if skill is None:
            if name != expected_all:
                raise Invalid("Wrong aggregate archive")
        elif not isinstance(skill, str) or not NAME.fullmatch(skill) or name != skill + ".zip" or skill in standalone:
            raise Invalid("Invalid standalone archive name")
        if name in names:
            raise Invalid("Duplicate archive")
        names.add(name)
        length, digest = row.get("bytes"), row.get("sha256")
        if (type(length) is not int or not 1 <= length <= MAX_ARCHIVE
                or not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest)):
            raise Invalid("Invalid archive manifest metadata")
        total += length
        if total > MAX_RELEASE_BYTES:
            raise Invalid("Release exceeds aggregate size limit")
        data = read_archive(out / name)
        if len(data) != length or sha(data) != digest:
            raise Invalid("Archive integrity mismatch: " + name)
        meta, entries = validate_archive(data)
        if skill is None:
            if meta["kind"] != "aggregate" or meta["version"] != version:
                raise Invalid("Aggregate version or kind mismatch")
            aggregate = (meta, entries)
        else:
            if meta["kind"] != "skill" or meta["skills"] != [skill]:
                raise Invalid("Standalone skill mismatch")
            standalone[skill] = {p[len(skill)+1:]: sha(raw) for p, raw in entries.items()}
    if aggregate is None or not standalone or len(standalone) != manifest.get("skillCount"):
        raise Invalid("Manifest skill coverage mismatch")
    if {p.name for p in out.iterdir()} != names | {"manifest.json", "SHA256SUMS.txt"}:
        raise Invalid("Unexpected or missing output file")
    sums = "".join(r["sha256"] + "  " + r["file"] + "\n" for r in rows).encode("ascii")
    if checked_file(out / "SHA256SUMS.txt") != sums:
        raise Invalid("Checksum list mismatch")
    meta, entries = aggregate
    if set(meta["skills"]) != set(standalone):
        raise Invalid("Aggregate catalog mismatch")
    for skill, files in standalone.items():
        prefix = "skills/" + skill + "/"
        combined = {p[len(prefix):]: sha(raw) for p, raw in entries.items() if p.startswith(prefix)}
        if files != combined:
            raise Invalid("Standalone/aggregate mismatch: " + skill)
    return {"version": version, "skills": len(standalone), "archives": len(names), "integrityVerified": True, "authenticityVerified": False}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    for action in ("build", "verify"):
        command = sub.add_parser(action)
        command.add_argument("--out", required=True, type=Path)
    for action in ("inspect", "extract"):
        command = sub.add_parser(action)
        command.add_argument("--archive", required=True, type=Path)
        command.add_argument("--sha256", required=True)
        if action == "extract":
            command.add_argument("--dest", required=True, type=Path)
    args = parser.parse_args()
    try:
        if args.action == "build":
            result = build(ROOT, args.out)
        elif args.action == "verify":
            result = verify(args.out)
        elif args.action == "inspect":
            result, _ = inspect_archive(args.archive, args.sha256)
        else:
            result = extract_archive(args.archive, args.sha256, args.dest)
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return 0
    except (Invalid, OSError, ValueError, KeyError, TypeError, AttributeError, RuntimeError, zipfile.BadZipFile) as error:
        print("Bundle operation failed: " + str(error), file=sys.stderr)
        return 1

if __name__ == "__main__":
    sys.exit(main())
