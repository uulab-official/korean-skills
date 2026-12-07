#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Bounded HWPX inspection and inline, single-run template substitution.
No full OWPML schema validation or Hancom rendering is performed.
"""
import argparse
import csv
import io
import hashlib
import hmac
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
MAX_BATCH_RECORDS = 20
MAX_BATCH_INPUT = 512 * 1024
MAX_BATCH_OUTPUT = 32 * 1024 * 1024
MAX_BATCH_WORK = 128 * 1024 * 1024
MAX_BATCH_ARCHIVE = MAX_BATCH_OUTPUT + 1024 * 1024
MAX_BATCH_MANIFEST = 1024 * 1024
MAX_FIELD_MAP_LOCATIONS = 1000
MAX_TABLE_GRID_SLOTS = 100_000
MAX_TABLE_GRID_WORK = 200_000
MAX_DOCUMENT_GRID_WORK = 1_000_000
MAX_TABLE_REPORT_ROWS = 1000
MAX_TABLE_ISSUES = 1000
SHA256 = re.compile(r"[0-9a-f]{64}\Z")
BATCH_REF = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,39}\Z")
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
    return inspect_entries(load_package(raw))


def inspect_entries(entries):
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

def bounded_attribute(node, name, minimum=0):
    """Return only a bounded numeric declaration, never arbitrary attribute text."""
    if node is None:
        return None
    value = node.getAttribute(name)
    if not re.fullmatch(r"[0-9]{1,10}", value):
        return None
    number = int(value)
    return number if minimum <= number <= 2147483647 else None


def unique_child(node, name):
    matches = [child for child in node.childNodes if hp_element(child, name)]
    return matches[0] if len(matches) == 1 else None


def cell_location(node, table):
    address = unique_child(node, "cellAddr")
    span = unique_child(node, "cellSpan")
    return {"tableOrdinal": table["ordinal"], "cellOrdinal": table["cells"],
            "rowIndex": bounded_attribute(address, "rowAddr"),
            "columnIndex": bounded_attribute(address, "colAddr"),
            "rowSpan": bounded_attribute(span, "rowSpan", 1),
            "columnSpan": bounded_attribute(span, "colSpan", 1)}


def section_field_locations(doc, edits, budget):
    """Locate supported tokens without returning document text or replacement values.

    Ordinals are traversal positions, not persistent OWPML IDs. Nested tables
    get independent cell counters and the nearest table/cell context.
    """
    by_node = {node: Counter(keys) for node, _, _, keys in edits}
    locations = []
    paragraphs = tables = cells = 0
    # Shared counters belong to the nearest paragraph/table. Run/cell
    # contexts themselves are inherited only by descendants of that node.
    stack = [(doc.documentElement, None, None, None, None)]
    while stack:
        node, paragraph, run, table, cell = stack.pop()
        if hp_element(node, "p"):
            paragraphs += 1
            paragraph = {"ordinal": paragraphs, "runs": 0,
                         "paragraphStyleRef": bounded_attribute(node, "paraPrIDRef"),
                         "styleRef": bounded_attribute(node, "styleIDRef")}
            run = None
        elif hp_element(node, "run") and paragraph is not None and hp_element(node.parentNode, "p"):
            paragraph["runs"] += 1
            run = {"runOrdinal": paragraph["runs"],
                   "characterStyleRef": bounded_attribute(node, "charPrIDRef")}
        elif hp_element(node, "tbl"):
            tables += 1
            table = {"ordinal": tables, "cells": 0}
            cell = None
        elif hp_element(node, "tc") and table is not None:
            cells += 1
            table["cells"] += 1
            cell = cell_location(node, table)
        if node in by_node and len(locations) < budget:
            for key, count in sorted(by_node[node].items()):
                if len(locations) >= budget:
                    break
                locations.append({"field": key, "count": count,
                                  "paragraphOrdinal": paragraph["ordinal"],
                                  "paragraphStyleRef": paragraph["paragraphStyleRef"],
                                  "styleRef": paragraph["styleRef"],
                                  **run, "cell": cell})
        for child in reversed(node.childNodes):
            if child.nodeType == Node.ELEMENT_NODE:
                stack.append((child, paragraph, run, table, cell))
    return {"paragraphCount": paragraphs, "tableCount": tables, "cellCount": cells,
            "locationCount": sum(len(keys) for keys in by_node.values()),
            "locations": locations}


def field_map(raw):
    """Read-only inventory of supported fields and their paragraph/table context."""
    entries = load_package(raw)
    sections = []
    supported, unsupported = Counter(), Counter()
    returned = total = 0
    for name in sorted(n for n in entries if SECTION.fullmatch(n)):
        doc = parse_xml(entries[name])
        try:
            edits, found, blocked = section_plan(doc)
            supported.update(found)
            unsupported.update(blocked)
            section = section_field_locations(doc, edits, max(0, MAX_FIELD_MAP_LOCATIONS - returned))
            total += section["locationCount"]
            returned += len(section["locations"])
            sections.append({"section": name, "placeholderCounts": dict(found),
                             "unsupportedPlaceholderCounts": dict(blocked), **section})
        finally:
            doc.unlink()
    return {"schemaVersion": 1, "templateSha256": sha256(raw),
            "placeholderCounts": dict(supported),
            "unsupportedPlaceholderCounts": dict(unsupported),
            "locationCount": total, "returnedLocationCount": returned,
            "locationsTruncated": returned < total,
            "sections": sections, "basicPackageChecksPassed": True,
            "schemaValidated": False, "renderingVerified": False,
            "outputWritten": False}


def direct_children(node, name):
    return [child for child in node.childNodes if hp_element(child, name)]


def check_table_grid(table, ordinal, report_issue, budget):
    """Review declared rectangular geometry, without interpreting layout or styles."""
    rows = direct_children(table, "tr")
    row_count = bounded_attribute(table, "rowCnt", 1)
    column_count = bounded_attribute(table, "colCnt", 1)
    local = Counter()
    cells = 0
    rectangles = []
    complete = True

    def issue(code, cell=None, row=None):
        local[code] += 1
        report_issue(code, ordinal, cell, row)

    if row_count is None or column_count is None:
        issue("invalid-table-dimensions")
        complete = False
    elif len(rows) != row_count:
        issue("declared-row-count-mismatch")
        complete = False

    dimensions_valid = row_count is not None and column_count is not None
    # A separate work budget covers both the grid and all attempted span
    # visits, so repeated overlapping rectangles cannot amplify CPU work.
    grid_slots = row_count * column_count if dimensions_valid else None
    area = 0
    for row_index, row in enumerate(rows):
        for cell in direct_children(row, "tc"):
            cells += 1
            location = cell_location(cell, {"ordinal": ordinal, "cells": cells})
            r, c = location["rowIndex"], location["columnIndex"]
            rs, cs = location["rowSpan"], location["columnSpan"]
            if r is None or c is None or rs is None or cs is None:
                issue("invalid-cell-address-or-span", cells, row_index)
                complete = False
                continue
            if r != row_index:
                issue("cell-row-address-mismatch", cells, row_index)
                complete = False
            if not dimensions_valid:
                continue
            if r + rs > row_count or c + cs > column_count:
                issue("cell-outside-declared-grid", cells, row_index)
                complete = False
                continue
            area += rs * cs
            # Retain only rectangles that could fit the bounded review.
            if grid_slots <= MAX_TABLE_GRID_SLOTS and area <= MAX_TABLE_GRID_WORK:
                rectangles.append((cells, row_index, r, c, rs, cs))

    if cells == 0:
        issue("no-direct-table-cells")
        complete = False
    coverage_checked = False
    uncovered = overlap_cells = None
    if dimensions_valid:
        work = grid_slots + area
        if grid_slots > MAX_TABLE_GRID_SLOTS or work > MAX_TABLE_GRID_WORK or work > budget[0]:
            issue("grid-review-work-limit")
        else:
            budget[0] -= work
            occupied = bytearray(grid_slots)
            overlap_cells = 0
            occupied_count = 0
            for cell, physical_row, r, c, rs, cs in rectangles:
                overlap = False
                for y in range(r, r + rs):
                    base = y * column_count
                    for x in range(c, c + cs):
                        index = base + x
                        if occupied[index]:
                            overlap = True
                        else:
                            occupied[index] = 1
                            occupied_count += 1
                if overlap:
                    overlap_cells += 1
                    issue("overlapping-cell-span", cell, physical_row)
            if complete:
                coverage_checked = True
                uncovered = grid_slots - occupied_count
                if uncovered:
                    issue("uncovered-grid-slots")
    return {"tableOrdinal": ordinal, "declaredRows": row_count, "declaredColumns": column_count,
            "directRowCount": len(rows), "directCellCount": cells,
            "gridSlots": grid_slots, "coverageChecked": coverage_checked,
            "uncoveredSlots": uncovered, "overlappingCellCount": overlap_cells,
            "issueCounts": dict(local), "declaredGridChecksPassed": coverage_checked and not local}


def table_check(raw):
    """Bounded, read-only review of direct row/cell geometry for every table."""
    entries = load_package(raw)
    summaries, issues = [], []
    issue_counts = Counter()
    table_count = passed_count = 0
    budget = [MAX_DOCUMENT_GRID_WORK]
    for name in sorted(n for n in entries if SECTION.fullmatch(n)):
        doc = parse_xml(entries[name])
        try:
            # Collect every table once in traversal order. Direct child
            # selection prevents a nested table contributing to its parent.
            def report_issue(code, ordinal, cell, row):
                issue_counts[code] += 1
                if len(issues) < MAX_TABLE_ISSUES:
                    issues.append({"code": code, "section": name, "tableOrdinal": ordinal,
                                   "cellOrdinal": cell, "physicalRowIndex": row})

            for ordinal, table in enumerate(doc.getElementsByTagNameNS(HP, "tbl"), 1):
                table_count += 1
                result = check_table_grid(table, ordinal, report_issue, budget)
                if result["declaredGridChecksPassed"]:
                    passed_count += 1
                if len(summaries) < MAX_TABLE_REPORT_ROWS:
                    summaries.append({"section": name, **result})
        finally:
            doc.unlink()
    issue_count = sum(issue_counts.values())
    return {"schemaVersion": 1, "documentSha256": sha256(raw),
            "tableCount": table_count, "passedTableCount": passed_count,
            "reviewTableCount": table_count - passed_count,
            "declaredGridChecksPassed": table_count > 0 and passed_count == table_count,
            "tables": summaries, "tablesTruncated": len(summaries) < table_count,
            "issueCount": issue_count, "issueCounts": dict(issue_counts), "issues": issues,
            "issuesTruncated": len(issues) < issue_count,
            "basicPackageChecksPassed": True, "schemaValidated": False,
            "renderingVerified": False, "outputWritten": False}


class TableGateFailure(Invalid):
    """At least one declared table grid failed or could not be reviewed."""


def enforce_table_gate(raw):
    """Review actual document bytes; no-table documents need no grid checks."""
    report = table_check(raw)
    if report["tableCount"] and not report["declaredGridChecksPassed"]:
        raise TableGateFailure("Declared table grid review failed.")
    return {"status": "passed" if report["tableCount"] else "not-applicable",
            "tableCount": report["tableCount"],
            "passedTableCount": report["passedTableCount"],
            "documentSha256": report["documentSha256"]}


def with_batch_gate_summary(result, checked, count):
    # Report policy success outside the embedded manifest; no new archive
    # metadata or claim that every document contained a table.
    if not checked:
        return result
    return {**result, "tableGate": {"status": "passed",
                                    "checkedDocumentCount": count,
                                    "tableFreeDocumentsAllowed": True}}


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

def growth_bound(value, fields):
    # Bound escaped UTF-8 expansion before materializing a replacement.
    # XML escapes at most six bytes per ASCII character here.
    return sum(max(0, len(fields[m.group(1)].encode("utf-8")) * 6
                   - len(m.group(0))) for m in TOKEN.finditer(value))


def editable_entries(raw):
    entries = load_package(raw)
    # This narrow editor deliberately rejects signed or macro/script-bearing templates.
    if any(any(s in n.lower() for s in ("signature", "macros", "scripts/"))
           for n in entries):
        raise Invalid("Signed or script-bearing packages are not supported.")
    # A cached image cannot be refreshed here; require a template without one.
    if any(n.lower().startswith("preview/") and n.lower() != "preview/prvtext.txt" for n in entries):
        raise Invalid("Remove cached preview images from an approved blank template before editing.")
    if any(n.casefold() == "preview/prvtext.txt" and n != "Preview/PrvText.txt" for n in entries):
        raise Invalid("Unsupported preview text path.")
    return entries


def serialize_package(entries):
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
    return result


def plain_run_text(run):
    """Only a direct, single hp:t, with an explicit numeric character style."""
    if not hp_element(run, "run") or bounded_attribute(run, "charPrIDRef") is None:
        return None
    children = [c for c in run.childNodes
                if not (c.nodeType == Node.TEXT_NODE and not c.data.strip())]
    if len(children) != 1 or not hp_element(children[0], "t"):
        return None
    node = children[0]
    if not all(c.nodeType in (Node.TEXT_NODE, Node.CDATA_SECTION_NODE) for c in node.childNodes):
        return None
    return node


def attribute_signature(node):
    return tuple(sorted((attr.namespaceURI or "", attr.name, attr.value)
                        for attr in node.attributes.values()))


def adjacent_plain_groups(paragraph):
    """Do not cross controls, mixed content, other styles or paragraph boundaries."""
    group = []
    previous = None
    for child in paragraph.childNodes:
        # Ignore XML indentation only, not explicit text or control elements.
        if child.nodeType == Node.TEXT_NODE and not child.data.strip():
            continue
        node = plain_run_text(child)
        signature = (attribute_signature(child), attribute_signature(node)) if node is not None else None
        if node is None or signature != previous:
            if group:
                yield group
            group = []
        if node is not None:
            group.append(node)
        previous = signature
    if group:
        yield group


def normalize_plain_group(doc, nodes):
    """Shift only boundaries inside a complete token; preserve concatenated text."""
    if len(nodes) < 2:
        return Counter()
    values = [text_content(node) for node in nodes]
    combined = "".join(values)
    ends = []
    offset = 0
    for value in values:
        offset += len(value)
        ends.append(offset)
    # Match and boundaries are ordered; each boundary is visited at most once.
    # Moving an internal boundary to the token end places the entire token in
    # its first run while keeping the run elements and all attributes intact.
    fixed = Counter()
    index = 0
    for match in TOKEN.finditer(combined):
        while index < len(ends) and ends[index] <= match.start():
            index += 1
        changed = False
        while index < len(ends) and ends[index] < match.end():
            ends[index] = match.end()
            index += 1
            changed = True
        if changed:
            fixed[match.group(1)] += 1
    if not fixed:
        return fixed
    offset = 0
    for node, original, end in zip(nodes, values, ends):
        updated = combined[offset:end]
        offset = end
        if updated == original:
            continue
        while node.firstChild:
            node.removeChild(node.firstChild).unlink()
        node.appendChild(doc.createTextNode(updated))
    return fixed


def normalize_template(raw, *, check_tables=False):
    """Explicitly repair narrowly supported same-style split tokens in a copy."""
    entries = editable_entries(raw)
    fixed = Counter()
    expected = Counter()
    changed_sections = 0
    expanded = sum(map(len, entries.values()))
    for name in sorted(n for n in entries if SECTION.fullmatch(n)):
        doc = parse_xml(entries[name])
        try:
            _, found, blocked = section_plan(doc)
            expected.update(found + blocked)
            if not blocked:
                continue
            section_fixed = Counter()
            for paragraph in doc.getElementsByTagNameNS(HP, "p"):
                paragraph_fixed = Counter()
                for group in adjacent_plain_groups(paragraph):
                    paragraph_fixed.update(normalize_plain_group(doc, group))
                if paragraph_fixed:
                    section_fixed.update(paragraph_fixed)
                    for cache in list(paragraph.childNodes):
                        if hp_element(cache, "linesegarray"):
                            paragraph.removeChild(cache).unlink()
            _, after, remaining = section_plan(doc)
            # All previously detected unsupported tokens must have been
            # repaired, with no token created, lost or silently skipped.
            if remaining or after != found + blocked or section_fixed != blocked:
                raise Invalid("Template has a split or mixed-content field that cannot be safely normalized.")
            updated = doc.toxml(encoding="UTF-8")
            expanded += len(updated) - len(entries[name])
            if len(updated) > MAX_XML or expanded > MAX_EXPANDED:
                raise Invalid("Normalized package exceeds size limit.")
            entries[name] = updated
            fixed.update(section_fixed)
            changed_sections += 1
        finally:
            doc.unlink()
    if not fixed:
        raise Invalid("No safely normalizable split placeholders were found.")
    if "Preview/PrvText.txt" in entries:
        try:
            preview = entries["Preview/PrvText.txt"].decode("utf-8")
        except UnicodeError:
            raise Invalid("Unsupported preview text encoding.") from None
        if set(TOKEN.findall(preview)) - set(expected):
            raise Invalid("Unfilled preview placeholder.")
    output = serialize_package(entries)
    summary = inspect(output)
    if summary["unsupportedPlaceholderCounts"] or summary["placeholderCounts"] != dict(expected):
        raise Invalid("Normalized template inventory changed unexpectedly.")
    if check_tables:
        summary["tableGate"] = enforce_table_gate(output)
    return output, {**summary, "normalizedPlaceholderCounts": dict(fixed),
                    "changedSections": changed_sections, "sourceSha256": sha256(raw),
                    "normalizedSha256": sha256(output), "normalizedBytes": len(output)}


def fill(raw, fields, *, check_tables=False):
    fields = validate_fields(fields)
    entries = editable_entries(raw)
    changed = set()
    counts = Counter()
    expanded = sum(map(len, entries.values()))
    for name in sorted(n for n in entries if SECTION.fullmatch(n)):
        doc = parse_xml(entries[name])
        try:
            edits, found, unsupported = section_plan(doc)
            if unsupported:
                raise Invalid("Split or mixed-content placeholder is not supported.")
            if set(found) - set(fields):
                raise Invalid("Template contains a field not supplied in input.")
            counts.update(found)
            growth = sum(growth_bound(value, fields) for _, _, value, _ in edits)
            if len(entries[name]) + growth > MAX_XML or expanded + growth > MAX_EXPANDED:
                raise Invalid("Template expansion exceeds size limit.")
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
                updated_bytes = doc.toxml(encoding="UTF-8")
                expanded += len(updated_bytes) - len(entries[name])
                if len(updated_bytes) > MAX_XML or expanded > MAX_EXPANDED:
                    raise Invalid("Edited package exceeds size limit.")
                entries[name] = updated_bytes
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
        if any(key not in fields for key in TOKEN.findall(preview)):
            raise Invalid("Unfilled preview placeholder.")
        growth = growth_bound(preview, fields)
        if len(entries["Preview/PrvText.txt"]) + growth > MAX_ENTRY or expanded + growth > MAX_EXPANDED:
            raise Invalid("Preview expansion exceeds size limit.")
        entries["Preview/PrvText.txt"] = TOKEN.sub(lambda m: fields[m.group(1)], preview).encode("utf-8")
        if TOKEN.search(entries["Preview/PrvText.txt"].decode("utf-8")):
            raise Invalid("Unfilled preview placeholder.")
    result = serialize_package(entries)
    summary = inspect(result)
    if summary["placeholderCounts"] or summary["unsupportedPlaceholderCounts"]:
        raise Invalid("Output contains an unfilled placeholder.")
    summary["replacements"] = dict(counts)
    summary["changedSections"] = len(changed)
    if check_tables:
        summary["tableGate"] = enforce_table_gate(result)
    return result, summary


def unique_fields(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise Invalid("Duplicate JSON field.")
        result[key] = value
    return result

def batch_records(envelope):
    if not isinstance(envelope, dict) or set(envelope) != {"records"}:
        raise Invalid("Expected a records envelope.")
    records = envelope["records"]
    if not isinstance(records, list) or not 1 <= len(records) <= MAX_BATCH_RECORDS:
        raise Invalid("Expected 1–20 batch records.")
    seen = set()
    validated = []
    for record in records:
        if not isinstance(record, dict) or set(record) != {"ref", "fields"}:
            raise Invalid("Invalid batch record fields.")
        ref = record["ref"]
        if not isinstance(ref, str) or not BATCH_REF.fullmatch(ref) or ref.casefold() in seen:
            raise Invalid("Invalid or duplicate batch reference.")
        seen.add(ref.casefold())
        validated.append((ref, validate_fields(record["fields"])))
    return validated


def parse_batch_csv(raw):
    """Decode bounded UTF-8 CSV into the exact existing batch input schema."""
    if len(raw) > MAX_BATCH_INPUT:
        raise Invalid("Batch CSV exceeds size limit.")
    try:
        reader = csv.reader(io.StringIO(raw.decode("utf-8-sig"), newline=""), strict=True)
        header = next(reader, [])
        if not 2 <= len(header) <= 101 or header[0] != "ref":
            raise Invalid("CSV header must start with ref followed by template field names.")
        keys = header[1:]
        if len(set(keys)) != len(keys) or any(not TOKEN.fullmatch("{{" + key + "}}") for key in keys):
            raise Invalid("Invalid or duplicate CSV field name.")
        rows = []
        for row in reader:
            if len(rows) >= MAX_BATCH_RECORDS:
                raise Invalid("Expected 1–20 batch records.")
            if len(row) != len(header):
                raise Invalid("CSV row does not match the header.")
            rows.append({"ref": row[0], "fields": dict(zip(keys, row[1:]))})
        result = {"records": rows}
        batch_records(result)
        return result
    except (UnicodeError, csv.Error):
        raise Invalid("Invalid UTF-8 CSV input.") from None


def batch_template(raw):
    """Export header names only; never include template text or record values."""
    entries = editable_entries(raw)
    summary = inspect_entries(entries)
    keys = sorted(summary["placeholderCounts"])
    if summary["unsupportedPlaceholderCounts"] or not 1 <= len(keys) <= 100:
        raise Invalid("Template must have 1–100 supported fields and no split placeholders.")
    if "Preview/PrvText.txt" in entries:
        try:
            preview = entries["Preview/PrvText.txt"].decode("utf-8")
        except UnicodeError:
            raise Invalid("Unsupported preview text encoding.") from None
        if set(TOKEN.findall(preview)) - set(keys):
            raise Invalid("Unfilled preview placeholder.")
    output = io.StringIO(newline="")
    csv.writer(output, lineterminator="\r\n").writerow(["ref", *keys])
    return output.getvalue().encode("utf-8-sig")


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def preview_fill(raw, fields, *, check_tables=False):
    """Generate and inspect exactly the same bytes as fill, without writing."""
    document, summary = fill(raw, fields, check_tables=check_tables)
    return {**summary, "templateSha256": sha256(raw),
            "documentSha256": sha256(document), "documentBytes": len(document),
            "outputWritten": False}


def verify_filled(raw, expected_sha256=None, template=None, fields=None, *, check_tables=False):
    """Read-only checks of a completed document and optional original-input replay."""
    if len(raw) > MAX_PACKAGE:
        raise Invalid("Package exceeds size limit.")
    if (template is None) != (fields is None):
        raise Invalid("Provide both the template and fields for rebuild verification.")
    digest = sha256(raw)
    if expected_sha256 is not None and (
            not is_hash(expected_sha256) or not hmac.compare_digest(digest, expected_sha256)):
        raise Invalid("Document SHA-256 mismatch.")
    entries = load_package(raw)
    summary = inspect_entries(entries)
    if summary["placeholderCounts"] or summary["unsupportedPlaceholderCounts"]:
        raise Invalid("Document contains an unfilled section placeholder.")
    for name, value in entries.items():
        if name.casefold() == "preview/prvtext.txt":
            try:
                preview = value.decode("utf-8")
            except UnicodeError:
                raise Invalid("Unsupported preview text encoding.") from None
            if TOKEN.search(preview):
                raise Invalid("Document contains an unfilled preview placeholder.")
    del entries
    rebuilt = False
    if template is not None:
        expected, _ = fill(template, fields)
        if expected != raw:
            raise Invalid("Document does not match the supplied original inputs.")
        rebuilt = True
    if check_tables:
        summary["tableGate"] = enforce_table_gate(raw)
    return {**summary, "schemaVersion": 1, "documentBytes": len(raw),
            "documentSha256": digest,
            "expectedDocumentSha256Matched": expected_sha256 is not None,
            "inputRebuildMatched": rebuilt, "authenticityVerified": False}


def prepare_batch(raw, envelope, *, check_tables=False):
    records = batch_records(envelope)
    entries = load_package(raw)
    if sum(map(len, entries.values())) * len(records) > MAX_BATCH_WORK:
        raise Invalid("Batch template work exceeds size limit.")
    del entries
    manifest = {"schemaVersion": 1, "templateSha256": sha256(raw),
                "recordCount": len(records), "documents": [],
                "schemaValidated": False, "renderingVerified": False}
    documents = []
    total = 0
    expanded_total = 0
    for ref, fields in records:
        document, summary = fill(raw, fields, check_tables=check_tables)
        total += len(document)
        with zipfile.ZipFile(io.BytesIO(document)) as archive:
            expanded_total += sum(info.file_size for info in archive.infolist())
        if expanded_total > MAX_BATCH_WORK:
            raise Invalid("Batch expanded output exceeds work limit.")
        if total > MAX_BATCH_OUTPUT:
            raise Invalid("Batch document output exceeds size limit.")
        name = "doc-" + ref + ".hwpx"
        documents.append((name, document))
        manifest["documents"].append({"ref": ref, "name": name,
                                      "bytes": len(document), "sha256": sha256(document),
                                      "replacements": summary["replacements"],
                                      "changedSections": summary["changedSections"]})
    return documents, manifest


def build_batch(raw, envelope, *, check_tables=False):
    documents, manifest = prepare_batch(raw, envelope, check_tables=check_tables)
    manifest_bytes = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_STORED) as archive:
        for name, data in [("manifest.json", manifest_bytes), *documents]:
            info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (stat.S_IFREG | 0o600) << 16
            archive.writestr(info, data)
    result = output.getvalue()
    if len(result) > MAX_BATCH_ARCHIVE:
        raise Invalid("Batch archive exceeds size limit.")
    return result, manifest


def is_hash(value):
    return isinstance(value, str) and SHA256.fullmatch(value) is not None


class PreviewMismatch(Invalid):
    """The generated bytes no longer match the explicitly reviewed digest."""


def check_expected_output(data, expected):
    if expected is None:
        return None
    if not is_hash(expected):
        raise Invalid("Expected a lowercase 64-character SHA-256.")
    actual = sha256(data)
    if not hmac.compare_digest(actual, expected):
        raise PreviewMismatch("Generated output differs from the reviewed digest.")
    return actual


def plan_batch(raw, envelope, *, check_tables=False):
    """Build the exact final ZIP in memory, including its outer metadata."""
    archive, manifest = build_batch(raw, envelope, check_tables=check_tables)
    result = {"schemaVersion": 1, "archiveSha256": sha256(archive),
              "archiveBytes": len(archive), "manifest": manifest,
              "outputWritten": False}
    return with_batch_gate_summary(result, check_tables, manifest["recordCount"])


def positive_int(value, maximum):
    return type(value) is int and 1 <= value <= maximum


def validate_batch_manifest(manifest):
    if not isinstance(manifest, dict) or set(manifest) != {
            "schemaVersion", "templateSha256", "recordCount", "documents",
            "schemaValidated", "renderingVerified"}:
        raise Invalid("Invalid batch manifest fields.")
    if (type(manifest["schemaVersion"]) is not int or manifest["schemaVersion"] != 1
            or not is_hash(manifest["templateSha256"])
            or manifest["schemaValidated"] is not False or manifest["renderingVerified"] is not False):
        raise Invalid("Unsupported batch manifest.")
    count, rows = manifest["recordCount"], manifest["documents"]
    if not positive_int(count, MAX_BATCH_RECORDS) or not isinstance(rows, list) or len(rows) != count:
        raise Invalid("Invalid batch document count.")
    seen = set()
    total = 0
    for row in rows:
        if not isinstance(row, dict) or set(row) != {
                "ref", "name", "bytes", "sha256", "replacements", "changedSections"}:
            raise Invalid("Invalid manifest document fields.")
        ref = row["ref"]
        if (not isinstance(ref, str) or not BATCH_REF.fullmatch(ref)
                or ref.casefold() in seen or row["name"] != "doc-" + ref + ".hwpx"
                or not positive_int(row["bytes"], MAX_PACKAGE)
                or not is_hash(row["sha256"])
                or not positive_int(row["changedSections"], MAX_FILES)):
            raise Invalid("Invalid manifest document metadata.")
        seen.add(ref.casefold())
        total += row["bytes"]
        counts = row["replacements"]
        if (not isinstance(counts, dict) or not 1 <= len(counts) <= 100
                or any(not TOKEN.fullmatch("{{" + key + "}}")
                       or not positive_int(value, MAX_EXPANDED)
                       for key, value in counts.items())):
            raise Invalid("Invalid manifest replacement counts.")
    if total > MAX_BATCH_OUTPUT:
        raise Invalid("Batch document output exceeds size limit.")


def read_batch(raw, expected_sha256=None, *, check_tables=False):
    """Read a bounded generated batch without extracting any ZIP member."""
    if len(raw) > MAX_BATCH_ARCHIVE:
        raise Invalid("Batch archive exceeds size limit.")
    digest = sha256(raw)
    if expected_sha256 is not None:
        if not is_hash(expected_sha256) or not hmac.compare_digest(digest, expected_sha256):
            raise Invalid("Batch archive SHA-256 mismatch.")
    try:
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            infos = archive.infolist()
            if not 2 <= len(infos) <= MAX_BATCH_RECORDS + 1 or infos[0].filename != "manifest.json":
                raise Invalid("Invalid batch archive layout.")
            seen = set()
            total = 0
            for info in infos:
                name = info.filename
                mode = stat.S_IFMT(info.external_attr >> 16)
                if (info.orig_filename != name or name.casefold() in seen
                        or info.is_dir() or mode not in (0, stat.S_IFREG)
                        or info.flag_bits & 1 or info.compress_type != zipfile.ZIP_STORED
                        or info.compress_size != info.file_size):
                    raise Invalid("Unsafe or unsupported batch ZIP entry.")
                seen.add(name.casefold())
                limit = MAX_BATCH_MANIFEST if name == "manifest.json" else MAX_PACKAGE
                if not positive_int(info.file_size, limit):
                    raise Invalid("Invalid batch ZIP entry size.")
                total += info.file_size
                if total > MAX_BATCH_ARCHIVE:
                    raise Invalid("Batch entries exceed size limit.")
            with archive.open(infos[0]) as entry:
                data = entry.read(MAX_BATCH_MANIFEST + 1)
            if len(data) != infos[0].file_size:
                raise Invalid("Batch manifest size mismatch.")
            manifest = json.loads(data.decode("utf-8"), object_pairs_hook=unique_fields)
            validate_batch_manifest(manifest)
            rows = manifest["documents"]
            if [info.filename for info in infos] != ["manifest.json", *[row["name"] for row in rows]]:
                raise Invalid("Batch members do not match manifest.")
            documents = []
            expanded_total = 0
            for info, row in zip(infos[1:], rows):
                if info.file_size != row["bytes"]:
                    raise Invalid("Batch document size mismatch.")
                with archive.open(info) as entry:
                    document = entry.read(row["bytes"] + 1)
                if len(document) != row["bytes"] or not hmac.compare_digest(sha256(document), row["sha256"]):
                    raise Invalid("Batch document SHA-256 mismatch.")
                # Bound cumulative inner expanded sizes before invoking XML inspection.
                with zipfile.ZipFile(io.BytesIO(document)) as inner:
                    expanded_total += sum(item.file_size for item in inner.infolist())
                if expanded_total > MAX_BATCH_WORK:
                    raise Invalid("Batch expanded output exceeds work limit.")
                summary = verify_filled(document, check_tables=check_tables)
                if row["changedSections"] > summary["sectionCount"]:
                    raise Invalid("Manifest changed section count exceeds document sections.")
                documents.append((row["name"], document))
            return manifest, documents, digest
    except Invalid:
        raise
    except (zipfile.BadZipFile, RuntimeError, NotImplementedError, OSError,
            EOFError, UnicodeError, json.JSONDecodeError, RecursionError):
        raise Invalid("Invalid or unsupported batch archive.") from None


def verify_batch(raw, expected_sha256=None, template=None, envelope=None, *, check_tables=False):
    manifest, documents, digest = read_batch(raw, expected_sha256, check_tables=check_tables)
    if (template is None) != (envelope is None):
        raise Invalid("Provide both the template and records for rebuild verification.")
    rebuilt = False
    if template is not None:
        if not hmac.compare_digest(sha256(template), manifest["templateSha256"]):
            raise Invalid("Original template SHA-256 mismatch.")
        expected_docs, expected_manifest = prepare_batch(template, envelope)
        # Compare complete document bytes and manifest, not only attacker-
        # controlled hashes. Outer ZIP metadata is deliberately not compared.
        if expected_manifest != manifest or expected_docs != documents:
            raise Invalid("Batch does not match the supplied original inputs.")
        rebuilt = True
    result = {"schemaVersion": 1, "archiveSha256": digest,
              "expectedArchiveSha256Matched": expected_sha256 is not None,
              "recordCount": manifest["recordCount"],
              "manifestIntegrityVerified": True,
              "basicPackageChecksPassed": True,
              "inputRebuildMatched": rebuilt,
              "authenticityVerified": False,
              "schemaValidated": False, "renderingVerified": False}
    return with_batch_gate_summary(result, check_tables, manifest["recordCount"])


def read_json(path, limit):
    return json.loads(bounded_read(path, limit).decode("utf-8-sig"),
                      object_pairs_hook=unique_fields)


def read_batch_input(args):
    if args.records_csv is not None:
        return parse_batch_csv(bounded_read(args.records_csv, MAX_BATCH_INPUT))
    if args.records is not None:
        return read_json(args.records, MAX_BATCH_INPUT)
    return None


def write_new(path, data):
    # Never open an existing output for writing. The caller must use a
    # trusted local directory. Remove a newly created incomplete file on
    # write failure; a failed exclusive open cannot remove existing data.
    target = Path(path)
    stream = target.open("xb")
    try:
        with stream:
            stream.write(data)
    except OSError:
        try:
            target.unlink()
        except OSError:
            pass
        raise


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    i = sub.add_parser("inspect")
    i.add_argument("template")
    mapping = sub.add_parser("field-map", help="Inspect supported field locations and table context")
    mapping.add_argument("template")
    tables = sub.add_parser("table-check", help="Review declared table grid coordinates and spans")
    tables.add_argument("template")
    tables.add_argument("--strict", action="store_true", help="Exit 1 unless at least one table exists and all grid checks pass")
    normalize_preview = sub.add_parser("normalize-preview", help="Check same-style split token repair without writing")
    normalize_preview.add_argument("template")
    normalize = sub.add_parser("normalize-template", help="Write a new template with safely repaired split tokens")
    normalize.add_argument("template")
    normalize.add_argument("--out", required=True)
    normalize.add_argument("--expect-sha256", required=True, help="Reviewed normalizedSha256 from normalize-preview")
    f = sub.add_parser("fill")
    f.add_argument("template")
    f.add_argument("--fields", required=True)
    f.add_argument("--out", required=True)
    f.add_argument("--expect-sha256", help="Require the reviewed fill-preview documentSha256")
    single_preview = sub.add_parser("fill-preview")
    single_preview.add_argument("template")
    single_preview.add_argument("--fields", required=True)
    single_verify = sub.add_parser("fill-verify")
    single_verify.add_argument("document")
    single_verify.add_argument("--sha256")
    single_verify.add_argument("--template")
    single_verify.add_argument("--fields")
    csv_template = sub.add_parser("batch-template")
    csv_template.add_argument("template")
    csv_template.add_argument("--out", required=True)
    preview = sub.add_parser("batch-preview")
    preview.add_argument("template")
    plan = sub.add_parser("batch-plan")
    plan.add_argument("template")
    batch = sub.add_parser("batch")
    batch.add_argument("template")
    batch.add_argument("--out", required=True)
    batch.add_argument("--expect-sha256", help="Require the reviewed batch-plan archiveSha256")
    verify = sub.add_parser("batch-verify")
    verify.add_argument("archive")
    verify.add_argument("--sha256")
    verify.add_argument("--template")
    for command in (preview, plan, batch, verify):
        source = command.add_mutually_exclusive_group(required=command is not verify)
        source.add_argument("--records")
        source.add_argument("--records-csv")
    for command in (normalize_preview, normalize, f, single_preview, single_verify,
                    preview, plan, batch, verify):
        command.add_argument("--check-tables", action="store_true",
                             help="Reject output if any declared table grid fails bounded review")
    args = parser.parse_args(argv)
    try:
        if args.action in ("fill", "batch", "normalize-template") and args.expect_sha256 is not None and not is_hash(args.expect_sha256):
            raise Invalid("Expected a lowercase 64-character SHA-256.")
        if args.action == "fill-verify":
            if (args.template is None) != (args.fields is None):
                raise Invalid("Provide both the template and fields for rebuild verification.")
            document = bounded_read(args.document, MAX_PACKAGE)
            template = bounded_read(args.template, MAX_PACKAGE) if args.template is not None else None
            fields = validate_fields(read_json(args.fields, 256 * 1024)) if args.fields is not None else None
            result = verify_filled(document, args.sha256, template, fields, check_tables=args.check_tables)
            print(json.dumps(result, ensure_ascii=False))
            return 0
        if args.action == "batch-verify":
            has_records = args.records is not None or args.records_csv is not None
            if (args.template is not None) != has_records:
                raise Invalid("Provide both the template and records for rebuild verification.")
            archive = bounded_read(args.archive, MAX_BATCH_ARCHIVE)
            template = bounded_read(args.template, MAX_PACKAGE) if args.template is not None else None
            records = read_batch_input(args)
            # Explicit JSON null is not an omitted records argument.
            if has_records:
                batch_records(records)
            result = verify_batch(archive, args.sha256, template, records, check_tables=args.check_tables)
            print(json.dumps(result, ensure_ascii=False))
            return 0
        raw = bounded_read(args.template, MAX_PACKAGE)
        if args.action == "inspect":
            result = inspect(raw)
        elif args.action == "field-map":
            result = field_map(raw)
        elif args.action == "table-check":
            result = table_check(raw)
            print(json.dumps(result, ensure_ascii=False))
            return 1 if args.strict and not result["declaredGridChecksPassed"] else 0
        elif args.action in ("normalize-preview", "normalize-template"):
            if args.action == "normalize-template" and Path(args.out).suffix.lower() != ".hwpx":
                raise Invalid("Output must have .hwpx extension.")
            output, result = normalize_template(raw, check_tables=args.check_tables)
            result["outputWritten"] = False
            if args.action == "normalize-template":
                check_expected_output(output, args.expect_sha256)
                write_new(args.out, output)
                result["outputWritten"] = True
                result["expectedOutputSha256Matched"] = True
        elif args.action == "fill":
            if Path(args.out).suffix.lower() != ".hwpx":
                raise Invalid("Output must have .hwpx extension.")
            output, result = fill(raw, read_json(args.fields, 256 * 1024), check_tables=args.check_tables)
            digest = check_expected_output(output, args.expect_sha256)
            write_new(args.out, output)
            if digest is not None:
                result = {**result, "documentSha256": digest, "expectedOutputSha256Matched": True}
        elif args.action == "fill-preview":
            result = preview_fill(raw, read_json(args.fields, 256 * 1024), check_tables=args.check_tables)
        elif args.action == "batch-template":
            if Path(args.out).suffix.lower() != ".csv":
                raise Invalid("Output must have .csv extension.")
            output = batch_template(raw)
            write_new(args.out, output)
            result = {"templateSha256": sha256(raw), "csvSha256": sha256(output),
                      "csvBytes": len(output), "headerOnly": True}
        elif args.action == "batch-preview":
            _, result = prepare_batch(raw, read_batch_input(args), check_tables=args.check_tables)
            result = with_batch_gate_summary(result, args.check_tables, result["recordCount"])
        elif args.action == "batch-plan":
            result = plan_batch(raw, read_batch_input(args), check_tables=args.check_tables)
        elif args.action == "batch":
            if Path(args.out).suffix.lower() != ".zip":
                raise Invalid("Batch output must have .zip extension.")
            output, result = build_batch(raw, read_batch_input(args), check_tables=args.check_tables)
            result = with_batch_gate_summary(result, args.check_tables, result["recordCount"])
            digest = check_expected_output(output, args.expect_sha256)
            write_new(args.out, output)
            if digest is not None:
                # This confirmation is external to the embedded manifest.
                result = {**result, "archiveSha256": digest, "expectedOutputSha256Matched": True}
        else:
            raise Invalid("Unsupported action.")
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except TableGateFailure:
        print("HWPX table grid review failed. Run table-check on the document or template before continuing.", file=sys.stderr)
        return 1
    except PreviewMismatch:
        print("HWPX output differs from the reviewed SHA-256. Generate a new preview and review it before writing.", file=sys.stderr)
        return 1
    except (Invalid, json.JSONDecodeError, UnicodeError, RecursionError):
        print("HWPX validation failed. Check template format, placeholder and input limits.", file=sys.stderr)
        return 1
    except OSError:
        print("Unable to read input or create a new output file.", file=sys.stderr)
        return 1

if __name__ == "__main__":
    sys.exit(main())
