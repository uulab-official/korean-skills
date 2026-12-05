#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Bounded HWPX inspection and inline, single-run template substitution.
No full OWPML schema validation or Hancom rendering is performed.
"""
import argparse
import io
import json
import re
import stat
import sys
import zipfile
from collections import Counter
from pathlib import Path
from xml.dom import minidom, Node

MAX_PACKAGE = 32 * 1024 * 1024
MAX_EXPANDED = 64 * 1024 * 1024
MAX_ENTRY = 16 * 1024 * 1024
MAX_XML = 4 * 1024 * 1024
MAX_FILES = 1000
MIME = b"application/hwp+zip"
HP = "http://www.hancom.co.kr/hwpml/2011/paragraph"
HS = "http://www.hancom.co.kr/hwpml/2011/section"
TOKEN = re.compile(r"\{\{([A-Z][A-Z0-9_]{0,63})\}\}")
SECTION = re.compile(r"Contents/section[0-9]+\.xml\Z")
REQUIRED = {"mimetype", "version.xml", "META-INF/container.xml",
            "Contents/header.xml", "Contents/content.hpf", "Contents/section0.xml"}
class Invalid(ValueError):
    pass

def bounded_read(path, limit):
    with Path(path).open("rb") as stream:
        data = stream.read(limit + 1)
    if len(data) > limit:
        raise Invalid("Input exceeds size limit.")
    return data

def parse_xml(data):
    if len(data) > MAX_XML:
        raise Invalid("XML exceeds size limit.")
    try:
        text = data.decode("utf-8-sig")
    except UnicodeError:
        raise Invalid("Only UTF-8 XML is supported.") from None
    if "\x00" in text or re.search(r"<!\s*(?:DOCTYPE|ENTITY)\b", text, re.I):
        raise Invalid("DTD, entity declarations and NUL are not supported.")
    # Forbid non-UTF-8 XML declarations before handing text to the XML parser.
    match = re.match(r'\s*<\?xml[^?]*encoding\s*=\s*["\']([^"\']+)["\']', text, re.I)
    if match and match.group(1).lower() not in ("utf-8", "utf8"):
        raise Invalid("Only UTF-8 XML is supported.")
    try:
        return minidom.parseString(text)
    except Exception:
        raise Invalid("Malformed XML.") from None

def load_package(raw):
    if len(raw) > MAX_PACKAGE:
        raise Invalid("Package exceeds size limit.")
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            infos = archive.infolist()
            if not infos or len(infos) > MAX_FILES:
                raise Invalid("Invalid archive entry count.")
            if infos[0].filename != "mimetype" or infos[0].compress_type != zipfile.ZIP_STORED:
                raise Invalid("Expected first, uncompressed mimetype entry.")
            seen = set()
            total = 0
            result = {}
            for info in infos:
                name = info.filename
                parts = name.rstrip("/").split("/")
                if (not name or len(name) > 300 or "\\" in name or ":" in name
                        or name.startswith("/") or any(p in ("", ".", "..") for p in parts)
                        or any(ord(c) < 32 for c in name)
                        or name.casefold() in seen or info.flag_bits & 1
                        or stat.S_ISLNK(info.external_attr >> 16)
                        or info.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED)):
                    raise Invalid("Unsafe, duplicate or unsupported ZIP entry.")
                seen.add(name.casefold())
                total += info.file_size
                if info.file_size > MAX_ENTRY or total > MAX_EXPANDED:
                    raise Invalid("Expanded package exceeds size limit.")
                if info.is_dir():
                    continue
                with archive.open(info) as entry:
                    content = entry.read(info.file_size + 1)
                if len(content) != info.file_size:
                    raise Invalid("ZIP entry length mismatch.")
                result[name] = content
    except Invalid:
        raise
    except (zipfile.BadZipFile, RuntimeError, NotImplementedError, OSError, EOFError):
        raise Invalid("Invalid or unsupported ZIP package.") from None
    if not REQUIRED.issubset(result) or result.get("mimetype") != MIME:
        raise Invalid("Missing basic HWPX package parts or wrong mimetype.")
    for name, data in result.items():
        if name.lower().endswith((".xml", ".hpf", ".rdf")):
            parse_xml(data).unlink()
    for name, data in result.items():
        if SECTION.fullmatch(name):
            doc = parse_xml(data)
            try:
                if doc.documentElement.namespaceURI != HS or doc.documentElement.localName != "sec":
                    raise Invalid("Unexpected section root.")
            finally:
                doc.unlink()
    return result

def hp_element(node, name):
    return (node is not None and node.nodeType == Node.ELEMENT_NODE
            and node.namespaceURI == HP and node.localName == name)


def paragraph_for(node):
    parent = node.parentNode
    while parent is not None and not hp_element(parent, "p"):
        parent = parent.parentNode
    return parent


def text_content(node):
    # Iterative traversal also sees text under unsupported mixed markup.
    pieces = []
    stack = list(reversed(node.childNodes))
    while stack:
        child = stack.pop()
        if child.nodeType in (Node.TEXT_NODE, Node.CDATA_SECTION_NODE):
            pieces.append(child.data)
        else:
            stack.extend(reversed(child.childNodes))
    return "".join(pieces)


def section_plan(doc):
    """Locate complete tokens within simple hp:p/hp:run/hp:t text.
    A split or mixed-content token is reported, never silently rewritten.
    Group only by the nearest paragraph so nested tables don't merge their
    text into the surrounding paragraph's placeholder inventory.
    """
    edits = []
    supported = Counter()
    groups = {}
    for node in doc.getElementsByTagNameNS(HP, "t"):
        # A nested hp:t is part of its outer mixed-content node, not a
        # second independent text stream.
        ancestor = node.parentNode
        nested = False
        while ancestor is not None:
            if hp_element(ancestor, "t"):
                nested = True
                break
            ancestor = ancestor.parentNode
        if nested:
            continue
        value = text_content(node)
        paragraph = paragraph_for(node)
        group = groups.setdefault(paragraph if paragraph is not None else node,
                                  {"parts": [], "supported": Counter()})
        group["parts"].append(value)
        if (paragraph is not None and hp_element(node.parentNode, "run")
                and node.parentNode.parentNode is paragraph
                and all(c.nodeType in (Node.TEXT_NODE, Node.CDATA_SECTION_NODE)
                        for c in node.childNodes)):
            keys = TOKEN.findall(value)
            if keys:
                edits.append((node, paragraph, value, keys))
                supported.update(keys)
                group["supported"].update(keys)
    unsupported = Counter()
    for group in groups.values():
        unsupported.update(Counter(TOKEN.findall("".join(group["parts"]))) - group["supported"])
    return edits, supported, unsupported


def inspect(raw):
    entries = load_package(raw)
    sections = sorted(n for n in entries if SECTION.fullmatch(n))
    counts, unsupported = Counter(), Counter()
    for name in sections:
        doc = parse_xml(entries[name])
        try:
            _, found, blocked = section_plan(doc)
            counts.update(found)
            unsupported.update(blocked)
        finally:
            doc.unlink()
    return {"basicPackageChecksPassed": True, "entryCount": len(entries),
            "sectionCount": len(sections), "placeholderCounts": dict(counts),
            "unsupportedPlaceholderCounts": dict(unsupported),
            "schemaValidated": False, "renderingVerified": False}

def validate_fields(fields):
    if not isinstance(fields, dict) or not fields or len(fields) > 100:
        raise Invalid("Expected 1–100 template fields.")
    for key, value in fields.items():
        if not isinstance(key, str) or not TOKEN.fullmatch("{{" + key + "}}"):
            raise Invalid("Invalid field key.")
        if (not isinstance(value, str) or len(value) > 1000
                or any(ord(c) < 32 or 0xD800 <= ord(c) <= 0xDFFF
                       or ord(c) in (0xFFFE, 0xFFFF) for c in value)
                or "{{" in value or "}}" in value):
            raise Invalid("Field values must be single-line XML-safe text, max 1000 characters.")
    return fields

def fill(raw, fields):
    fields = validate_fields(fields)
    entries = load_package(raw)
    # This narrow editor deliberately rejects signed or macro/script-bearing templates.
    if any(any(s in n.lower() for s in ("signature", "macros", "scripts/"))
           for n in entries):
        raise Invalid("Signed or script-bearing packages are not supported.")
    # A cached image cannot be refreshed here; require a template without one.
    if any(n.lower().startswith("preview/") and n.lower() != "preview/prvtext.txt" for n in entries):
        raise Invalid("Remove cached preview images from an approved blank template before editing.")
    changed = set()
    counts = Counter()
    for name in sorted(n for n in entries if SECTION.fullmatch(n)):
        doc = parse_xml(entries[name])
        try:
            edits, found, unsupported = section_plan(doc)
            if unsupported:
                raise Invalid("Split or mixed-content placeholder is not supported.")
            if set(found) - set(fields):
                raise Invalid("Template contains a field not supplied in input.")
            counts.update(found)
            edited_paragraphs = set()
            for node, paragraph, value, _ in edits:
                updated = TOKEN.sub(lambda m: fields[m.group(1)], value)
                while node.firstChild:
                    node.removeChild(node.firstChild).unlink()
                node.appendChild(doc.createTextNode(updated))
                edited_paragraphs.add(paragraph)
            for paragraph in edited_paragraphs:
                # Clear only layout caches of paragraphs actually edited.
                for cache in list(paragraph.childNodes):
                    if hp_element(cache, "linesegarray"):
                        paragraph.removeChild(cache).unlink()
            if edits:
                _, remaining, unsupported = section_plan(doc)
                if remaining or unsupported:
                    raise Invalid("Unfilled or newly formed placeholder.")
                entries[name] = doc.toxml(encoding="UTF-8")
                changed.add(name)
        finally:
            doc.unlink()
    if set(counts) != set(fields):
        raise Invalid("Each supplied field must match a supported hp:t placeholder.")
    if "Preview/PrvText.txt" in entries:
        try:
            preview = entries["Preview/PrvText.txt"].decode("utf-8")
        except UnicodeError:
            raise Invalid("Unsupported preview text encoding.") from None
        entries["Preview/PrvText.txt"] = TOKEN.sub(lambda m: fields.get(m.group(1), m.group(0)), preview).encode("utf-8")
        if TOKEN.search(entries["Preview/PrvText.txt"].decode("utf-8")):
            raise Invalid("Unfilled preview placeholder.")
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
        # Fixed metadata makes the same template and fields reproducible
        # within a matching Python/zlib runtime. Keep mimetype first/stored.
        for name in ["mimetype", *[n for n in entries if n != "mimetype"]]:
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (stat.S_IFREG | 0o600) << 16
            archive.writestr(info, entries[name],
                             compress_type=zipfile.ZIP_STORED if name == "mimetype" else zipfile.ZIP_DEFLATED,
                             compresslevel=6)
    result = output.getvalue()
    summary = inspect(result)
    if summary["placeholderCounts"] or summary["unsupportedPlaceholderCounts"]:
        raise Invalid("Output contains an unfilled placeholder.")
    summary["replacements"] = dict(counts)
    summary["changedSections"] = len(changed)
    return result, summary


def unique_fields(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise Invalid("Duplicate JSON field.")
        result[key] = value
    return result

def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    i = sub.add_parser("inspect")
    i.add_argument("template")
    f = sub.add_parser("fill")
    f.add_argument("template")
    f.add_argument("--fields", required=True)
    f.add_argument("--out", required=True)
    args = parser.parse_args(argv)
    try:
        raw = bounded_read(args.template, MAX_PACKAGE)
        if args.action == "inspect":
            result = inspect(raw)
        else:
            if Path(args.out).suffix.lower() != ".hwpx":
                raise Invalid("Output must have .hwpx extension.")
            fields = json.loads(bounded_read(args.fields, 256 * 1024).decode("utf-8-sig"),
                                object_pairs_hook=unique_fields)
            output, result = fill(raw, fields)
            with Path(args.out).open("xb") as stream:
                stream.write(output)
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except (Invalid, json.JSONDecodeError, UnicodeError, RecursionError):
        print("HWPX validation failed. Check template format, placeholder and input limits.", file=sys.stderr)
        return 1
    except OSError:
        print("Unable to read input or create a new output file.", file=sys.stderr)
        return 1

if __name__ == "__main__":
    sys.exit(main())
