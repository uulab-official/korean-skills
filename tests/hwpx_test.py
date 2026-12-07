import importlib.util
import hashlib
import io
import json
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / "skills/kr-hwpx-document/scripts/hwpx.py"
spec = importlib.util.spec_from_file_location("hwpx_tool", SCRIPT)
hwpx = importlib.util.module_from_spec(spec)
spec.loader.exec_module(hwpx)

def package(extra=None, section=None, mime=hwpx.MIME):
    # Synthetic package structure, not a render-tested OWPML document.
    entries = {"version.xml": b"<version/>", "META-INF/container.xml": b"<container/>",
               "Contents/header.xml": b"<head/>", "Contents/content.hpf": b"<package/>",
               "Contents/section0.xml": section or (
                   '<hs:sec xmlns:hs="' + hwpx.HS + '" xmlns:hp="' + hwpx.HP +
                   '"><hp:p><hp:run><hp:t>{{TITLE}}</hp:t></hp:run><hp:linesegarray/></hp:p></hs:sec>').encode(),
               "Preview/PrvText.txt": b"{{TITLE}}"}
    entries.update(extra or {})
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED) as z:
        z.writestr("mimetype", mime, compress_type=zipfile.ZIP_STORED)
        for name, value in entries.items():
            z.writestr(name, value)
    return out.getvalue()

class HWPXTests(unittest.TestCase):
    def test_inspect_and_fill(self):
        raw = package()
        self.assertEqual(hwpx.inspect(raw)["placeholderCounts"], {"TITLE": 1})
        filled, summary = hwpx.fill(raw, {"TITLE": "한국어 & <확인>"})
        self.assertEqual(summary["replacements"], {"TITLE": 1})
        self.assertFalse(summary["renderingVerified"])
        with zipfile.ZipFile(io.BytesIO(filled)) as z:
            self.assertEqual(z.infolist()[0].filename, "mimetype")
            self.assertEqual(z.infolist()[0].compress_type, zipfile.ZIP_STORED)
            s = z.read("Contents/section0.xml")
            self.assertIn("한국어 &amp; &lt;확인&gt;".encode(), s)
            self.assertNotIn(b"linesegarray", s)
            self.assertEqual(z.read("Contents/header.xml"), b"<head/>")
            self.assertEqual(z.read("Preview/PrvText.txt").decode(), "한국어 & <확인>")
        self.assertEqual(hwpx.inspect(raw)["placeholderCounts"], {"TITLE": 1})

    def test_unsafe_package(self):
        for raw in (package(extra={"../escape": b"x"}), package(mime=b"wrong"),
                    package(extra={"contents/header.xml": b"<x/>"}),
                    package(extra={"a.xml": b'<!DOCTYPE x [<!ENTITY a "b">]><x>&a;</x>'})):
            with self.subTest(raw=raw[:20]):
                with self.assertRaises(hwpx.Invalid):
                    hwpx.inspect(raw)

    def test_missing_fields_and_bad_values(self):
        for fields in ({"UNKNOWN": "x"}, {"TITLE": "a\nb"}, {"TITLE": "{{OTHER}}"}):
            with self.assertRaises(hwpx.Invalid):
                hwpx.fill(package(), fields)

    def test_preview_and_signature_rejected(self):
        for extra in ({"Preview/PrvImage.png": b"dummy"}, {"META-INF/signatures.xml": b"<sig/>"}):
            with self.assertRaises(hwpx.Invalid):
                hwpx.fill(package(extra=extra), {"TITLE": "x"})

    def test_cli_refuses_overwrite(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            template = root / "template.hwpx"
            fields = root / "fields.json"
            out = root / "result.hwpx"
            raw = package()
            template.write_bytes(raw)
            fields.write_text(json.dumps({"TITLE": "예제"}), encoding="utf-8")
            cmd = [sys.executable, str(SCRIPT), "fill", str(template), "--fields", str(fields), "--out", str(out)]
            r = subprocess.run(cmd, capture_output=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            saved = out.read_bytes()
            again = subprocess.run(cmd, capture_output=True)
            self.assertNotEqual(again.returncode, 0)
            self.assertEqual(out.read_bytes(), saved)
            self.assertEqual(template.read_bytes(), raw)


    def test_inline_repeated_tokens_keep_run_style_and_other_paragraph_caches(self):
        section = ('<hs:sec xmlns:hs="' + hwpx.HS + '" xmlns:hp="' + hwpx.HP +
                   '"><hp:p><hp:run charPrIDRef="7"><hp:t>수신: {{NAME}} / {{TITLE}} / {{NAME}}</hp:t></hp:run>'
                   '<hp:linesegarray/></hp:p><hp:p><hp:run charPrIDRef="9"><hp:t>그대로</hp:t></hp:run>'
                   '<hp:linesegarray/></hp:p></hs:sec>').encode()
        raw = package(section=section, extra={"Preview/PrvText.txt": b"{{NAME}} / {{TITLE}}"})
        fields = {"NAME": "가 & 나", "TITLE": "<검토>"}
        summary = hwpx.inspect(raw)
        self.assertEqual(summary["placeholderCounts"], {"NAME": 2, "TITLE": 1})
        self.assertEqual(summary["unsupportedPlaceholderCounts"], {})
        filled, info = hwpx.fill(raw, fields)
        self.assertEqual(info["replacements"], {"NAME": 2, "TITLE": 1})
        self.assertEqual(info["placeholderCounts"], {})
        self.assertEqual(info["unsupportedPlaceholderCounts"], {})
        self.assertEqual(filled, hwpx.fill(raw, fields)[0])
        with zipfile.ZipFile(io.BytesIO(filled)) as z:
            doc = hwpx.parse_xml(z.read("Contents/section0.xml"))
            try:
                paragraphs = doc.getElementsByTagNameNS(hwpx.HP, "p")
                self.assertEqual(hwpx.text_content(paragraphs[0]), "수신: 가 & 나 / <검토> / 가 & 나")
                self.assertEqual(paragraphs[0].getElementsByTagNameNS(hwpx.HP, "run")[0].getAttribute("charPrIDRef"), "7")
                self.assertEqual(len(paragraphs[0].getElementsByTagNameNS(hwpx.HP, "linesegarray")), 0)
                self.assertEqual(len(paragraphs[1].getElementsByTagNameNS(hwpx.HP, "linesegarray")), 1)
                self.assertEqual(hwpx.text_content(paragraphs[1]), "그대로")
                self.assertEqual(z.read("Preview/PrvText.txt").decode(), "가 & 나 / <검토>")
                self.assertTrue(all(i.date_time == (1980, 1, 1, 0, 0, 0) for i in z.infolist()))
            finally:
                doc.unlink()

    def test_split_mixed_and_out_of_paragraph_tokens_are_reported_and_rejected(self):
        for body in (
            "<hp:p><hp:run><hp:t>{{TI</hp:t></hp:run><hp:run><hp:t>TLE}}</hp:t></hp:run></hp:p>",
            "<hp:p><hp:run><hp:t>{{TI<hp:mark/>TLE}}</hp:t></hp:run></hp:p>",
            "<hp:t>{{TITLE}}</hp:t>",
        ):
            section = ('<hs:sec xmlns:hs="' + hwpx.HS + '" xmlns:hp="' + hwpx.HP + '">' + body + '</hs:sec>').encode()
            raw = package(section=section)
            self.assertEqual(hwpx.inspect(raw)["unsupportedPlaceholderCounts"], {"TITLE": 1})
            self.assertEqual(hwpx.inspect(raw)["placeholderCounts"], {})
            with self.assertRaises(hwpx.Invalid):
                hwpx.fill(raw, {"TITLE": "x"})

    def test_separate_paragraphs_are_not_joined_as_a_split_token(self):
        section = ('<hs:sec xmlns:hs="' + hwpx.HS + '" xmlns:hp="' + hwpx.HP +
                   '"><hp:p><hp:run><hp:t>{{TI</hp:t></hp:run></hp:p>'
                   '<hp:p><hp:run><hp:t>TLE}}</hp:t></hp:run></hp:p></hs:sec>').encode()
        raw = package(section=section, extra={"Preview/PrvText.txt": b""})
        self.assertEqual(hwpx.inspect(raw)["unsupportedPlaceholderCounts"], {})
        with self.assertRaises(hwpx.Invalid):
            hwpx.fill(raw, {"TITLE": "x"})

    def test_newly_formed_tokens_are_rejected(self):
        section = ('<hs:sec xmlns:hs="' + hwpx.HS + '" xmlns:hp="' + hwpx.HP +
                   '"><hp:p><hp:run><hp:t>{{LEFT}}{{MIDDLE}}{{RIGHT}}</hp:t></hp:run></hp:p></hs:sec>').encode()
        raw = package(section=section, extra={"Preview/PrvText.txt": b""})
        with self.assertRaises(hwpx.Invalid):
            hwpx.fill(raw, {"LEFT": "{", "MIDDLE": "{NEW}", "RIGHT": "}"})

    def test_cli_duplicate_fields_create_no_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            template = root / "template.hwpx"
            fields = root / "fields.json"
            out = root / "result.hwpx"
            template.write_bytes(package())
            fields.write_text('{"TITLE":"one","TITLE":"two"}', encoding="utf-8")
            r = subprocess.run([sys.executable, str(SCRIPT), "fill", str(template),
                                "--fields", str(fields), "--out", str(out)], capture_output=True)
            self.assertNotEqual(r.returncode, 0)
            self.assertFalse(out.exists())


    def test_batch_manifest_hashes_and_independent_documents(self):
        raw = package()
        records = {"records": [
            {"ref": "Q-001", "fields": {"TITLE": "합성 견적 A & B"}},
            {"ref": "Q-002", "fields": {"TITLE": "합성 견적 C"}},
        ]}
        result, manifest = hwpx.build_batch(raw, records)
        self.assertEqual(hwpx.build_batch(raw, records), (result, manifest))
        self.assertEqual(hwpx.prepare_batch(raw, records)[1], manifest)
        self.assertEqual(manifest["templateSha256"], hashlib.sha256(raw).hexdigest())
        self.assertFalse(manifest["renderingVerified"])
        self.assertNotIn("합성 견적", json.dumps(manifest, ensure_ascii=False))
        with zipfile.ZipFile(io.BytesIO(result)) as archive:
            self.assertEqual(archive.namelist(), ["manifest.json", "doc-Q-001.hwpx", "doc-Q-002.hwpx"])
            self.assertEqual(json.loads(archive.read("manifest.json")), manifest)
            for row, record in zip(manifest["documents"], records["records"]):
                data = archive.read(row["name"])
                self.assertEqual(len(data), row["bytes"])
                self.assertEqual(hashlib.sha256(data).hexdigest(), row["sha256"])
                self.assertEqual(hwpx.inspect(data)["placeholderCounts"], {})
                with zipfile.ZipFile(io.BytesIO(data)) as document:
                    self.assertEqual(document.read("Preview/PrvText.txt").decode(), record["fields"]["TITLE"])

    def test_batch_rejects_invalid_records_and_bounded_work(self):
        good = {"ref": "A", "fields": {"TITLE": "x"}}
        for records in ([], [good] * 21, [good, {**good, "ref": "a"}],
                        [{**good, "ref": "../escape"}], [{**good, "ref": "가"}],
                        [{**good, "file": "x"}], [{**good, "fields": {"UNKNOWN": "x"}}],
                        [good, {"ref": "B", "fields": {"TITLE": "\n"}}]):
            with self.subTest(records=len(records)):
                with self.assertRaises(hwpx.Invalid):
                    hwpx.build_batch(package(), {"records": records})
        with patch.object(hwpx, "MAX_BATCH_WORK", 1):
            with self.assertRaises(hwpx.Invalid):
                hwpx.prepare_batch(package(), {"records": [good]})
        with patch.object(hwpx, "MAX_BATCH_OUTPUT", 1):
            with self.assertRaises(hwpx.Invalid):
                hwpx.prepare_batch(package(), {"records": [good]})

    def test_fill_rejects_expansion_before_serializing(self):
        section = ('<hs:sec xmlns:hs="' + hwpx.HS + '" xmlns:hp="' + hwpx.HP +
                   '"><hp:p><hp:run><hp:t>' + '{{TITLE}}' * 100 +
                   '</hp:t></hp:run></hp:p></hs:sec>').encode()
        raw = package(section=section)
        with patch.object(hwpx, "MAX_XML", 4096):
            with self.assertRaises(hwpx.Invalid):
                hwpx.fill(raw, {"TITLE": "&" * 100})

    def test_batch_cli_preview_no_write_and_late_failure_no_partial_archive(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            template, records, out = root / "template.hwpx", root / "records.json", root / "batch.zip"
            raw = package()
            template.write_bytes(raw)
            valid = {"records": [{"ref": "A", "fields": {"TITLE": "예제"}},
                                 {"ref": "B", "fields": {"TITLE": "다른 예제"}}]}
            records.write_text(json.dumps(valid), encoding="utf-8")
            args = [str(template), "--records", str(records)]
            preview = subprocess.run([sys.executable, str(SCRIPT), "batch-preview", *args], capture_output=True)
            self.assertEqual(preview.returncode, 0, preview.stderr)
            self.assertFalse(out.exists())
            cmd = [sys.executable, str(SCRIPT), "batch", *args, "--out", str(out)]
            invalid = {"records": [valid["records"][0], {"ref": "B", "fields": {"WRONG": "x"}}]}
            records.write_text(json.dumps(invalid), encoding="utf-8")
            bad = subprocess.run(cmd, capture_output=True)
            self.assertNotEqual(bad.returncode, 0)
            self.assertFalse(out.exists())
            records.write_text(json.dumps(valid), encoding="utf-8")
            created = subprocess.run(cmd, capture_output=True)
            self.assertEqual(created.returncode, 0, created.stderr)
            self.assertEqual(json.loads(created.stdout), json.loads(preview.stdout))
            saved = out.read_bytes()
            self.assertNotEqual(subprocess.run(cmd, capture_output=True).returncode, 0)
            self.assertEqual(out.read_bytes(), saved)
            self.assertEqual(template.read_bytes(), raw)


    def test_batch_verify_hash_and_rebuild(self):
        template = package()
        records = {"records": [{"ref": "A", "fields": {"TITLE": "예제"}}]}
        raw, _ = hwpx.build_batch(template, records)
        result = hwpx.verify_batch(raw)
        self.assertTrue(result["manifestIntegrityVerified"])
        self.assertFalse(result["inputRebuildMatched"])
        self.assertFalse(result["expectedArchiveSha256Matched"])
        self.assertFalse(result["authenticityVerified"])
        self.assertFalse(result["renderingVerified"])
        digest = hashlib.sha256(raw).hexdigest()
        result = hwpx.verify_batch(raw, digest, template, records)
        self.assertTrue(result["inputRebuildMatched"])
        self.assertTrue(result["expectedArchiveSha256Matched"])
        self.assertEqual(result["archiveSha256"], digest)
        for args in ({"expected_sha256": "0" * 64},
                     {"expected_sha256": "invalid"},
                     {"template": template},
                     {"envelope": records},
                     {"template": template, "envelope": {"records": [{"ref": "A", "fields": {"TITLE": "다른 값"}}]}},
                     {"template": package(extra={"extra.txt": b"x"}), "envelope": records}):
            with self.assertRaises(hwpx.Invalid):
                hwpx.verify_batch(raw, **args)

    @staticmethod
    def rewrite_batch(raw, edit):
        with zipfile.ZipFile(io.BytesIO(raw)) as z:
            members = [(info.filename, z.read(info)) for info in z.infolist()]
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_STORED) as z:
            for name, data in edit(members):
                z.writestr(name, data)
        return out.getvalue()

    def test_batch_verify_rejects_missing_extra_unsafe_and_tampered_members(self):
        records = {"records": [{"ref": "A", "fields": {"TITLE": "x"}}]}
        raw, _ = hwpx.build_batch(package(), records)
        for edit in (
                lambda m: m[:-1],
                lambda m: m + [("extra.txt", b"x")],
                lambda m: [m[0], ("../doc-A.hwpx", m[1][1])],
                lambda m: [m[0], ("DOC-A.HWPX", m[1][1])],
                lambda m: [m[0], (m[1][0], bytes([m[1][1][0] ^ 1]) + m[1][1][1:])],
                lambda m: list(reversed(m)),
                lambda m: [("manifest.json", b'{"schemaVersion":1,"schemaVersion":1}'), m[1]]):
            with self.assertRaises(hwpx.Invalid):
                hwpx.verify_batch(self.rewrite_batch(raw, edit))
        with self.assertRaises(hwpx.Invalid):
            hwpx.verify_batch(raw[:100])

    def test_batch_verify_rejects_false_claims_and_invalid_manifest_types(self):
        raw, _ = hwpx.build_batch(package(), {"records": [{"ref": "A", "fields": {"TITLE": "x"}}]})
        def mutate(members, update):
            manifest = json.loads(members[0][1])
            update(manifest)
            return [("manifest.json", json.dumps(manifest).encode()), *members[1:]]
        for change in (
                lambda m: m.update(renderingVerified=True),
                lambda m: m.update(schemaValidated=True),
                lambda m: m.update(recordCount=True),
                lambda m: m.update(schemaVersion=True),
                lambda m: m.update(extra="x"),
                lambda m: m["documents"][0].update(bytes=True),
                lambda m: m["documents"][0].update(changedSections=1000),
                lambda m: m["documents"][0].update(replacements={"TITLE": False}),
                lambda m: m["documents"][0].update(sha256="bad")):
            with self.assertRaises(hwpx.Invalid):
                hwpx.verify_batch(self.rewrite_batch(raw, lambda members: mutate(members, change)))

    def test_batch_verify_rebuild_detects_self_consistent_rewritten_manifest(self):
        template = package()
        records = {"records": [{"ref": "A", "fields": {"TITLE": "원본"}}]}
        original, _ = hwpx.build_batch(template, records)
        changed, _ = hwpx.build_batch(template, {"records": [{"ref": "A", "fields": {"TITLE": "변경"}}]})
        self.assertTrue(hwpx.verify_batch(changed)["manifestIntegrityVerified"])
        with self.assertRaises(hwpx.Invalid):
            hwpx.verify_batch(changed, hashlib.sha256(original).hexdigest())
        with self.assertRaises(hwpx.Invalid):
            hwpx.verify_batch(changed, template=template, envelope=records)
        # Rehashing an unfinished document still cannot pass basic content checks.
        def unfinished(members):
            manifest = json.loads(members[0][1])
            manifest["documents"][0].update(bytes=len(template), sha256=hashlib.sha256(template).hexdigest())
            return [("manifest.json", json.dumps(manifest).encode()), (members[1][0], template)]
        with self.assertRaises(hwpx.Invalid):
            hwpx.verify_batch(self.rewrite_batch(original, unfinished))

    def test_batch_verify_cli_is_read_only_and_checks_original_inputs(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            template, records, output = root / "template.hwpx", root / "records.json", root / "batch.zip"
            source = package()
            envelope = {"records": [{"ref": "A", "fields": {"TITLE": "예제"}}]}
            raw, _ = hwpx.build_batch(source, envelope)
            template.write_bytes(source)
            records.write_text(json.dumps(envelope), encoding="utf-8")
            output.write_bytes(raw)
            command = [sys.executable, str(SCRIPT), "batch-verify", str(output)]
            verified = subprocess.run(command + ["--template", str(template), "--records", str(records),
                                      "--sha256", hashlib.sha256(raw).hexdigest()], capture_output=True)
            self.assertEqual(verified.returncode, 0, verified.stderr)
            self.assertTrue(json.loads(verified.stdout)["inputRebuildMatched"])
            self.assertNotEqual(subprocess.run(command + ["--records", str(records)], capture_output=True).returncode, 0)
            records.write_text("null", encoding="utf-8")
            self.assertNotEqual(subprocess.run(command + ["--template", str(template), "--records", str(records)],
                                              capture_output=True).returncode, 0)
            self.assertEqual(output.read_bytes(), raw)
            self.assertEqual(template.read_bytes(), source)
            self.assertEqual(sorted(p.name for p in root.iterdir()), ["batch.zip", "records.json", "template.hwpx"])

    def test_single_preview_and_verify_match_exact_generated_document(self):
        template = package()
        fields = {"TITLE": "개인정보 예제 & <확인>"}
        filled, summary = hwpx.fill(template, fields)
        preview = hwpx.preview_fill(template, fields)
        self.assertFalse(preview["outputWritten"])
        self.assertEqual(preview["documentBytes"], len(filled))
        self.assertEqual(preview["documentSha256"], hashlib.sha256(filled).hexdigest())
        self.assertEqual(preview["templateSha256"], hashlib.sha256(template).hexdigest())
        self.assertEqual(preview["replacements"], summary["replacements"])
        self.assertNotIn(fields["TITLE"], json.dumps(preview, ensure_ascii=False))
        checked = hwpx.verify_filled(filled)
        self.assertTrue(checked["basicPackageChecksPassed"])
        self.assertFalse(checked["inputRebuildMatched"])
        self.assertFalse(checked["expectedDocumentSha256Matched"])
        self.assertFalse(checked["authenticityVerified"])
        self.assertFalse(checked["schemaValidated"])
        self.assertFalse(checked["renderingVerified"])
        checked = hwpx.verify_filled(filled, preview["documentSha256"], template, fields)
        self.assertTrue(checked["inputRebuildMatched"])
        self.assertTrue(checked["expectedDocumentSha256Matched"])
        self.assertNotIn(fields["TITLE"], json.dumps(checked, ensure_ascii=False))

    def test_single_verify_rejects_unfinished_malformed_and_mismatched_inputs(self):
        template = package()
        fields = {"TITLE": "원본"}
        filled, _ = hwpx.fill(template, fields)
        changed, _ = hwpx.fill(template, {"TITLE": "다른 값"})
        self.assertTrue(hwpx.verify_filled(changed)["basicPackageChecksPassed"])
        for args in (
                {"expected_sha256": "0" * 64},
                {"expected_sha256": "not-a-hash"},
                {"template": template},
                {"fields": fields},
                {"template": template, "fields": {"TITLE": "다른 값"}},
                {"template": package(extra={"extra.txt": b"x"}), "fields": fields}):
            with self.subTest(args=args), self.assertRaises(hwpx.Invalid):
                hwpx.verify_filled(filled, **args)
        with self.assertRaises(hwpx.Invalid):
            hwpx.verify_filled(template)
        with self.assertRaises(hwpx.Invalid):
            hwpx.verify_filled(filled[:100])
        finished_section = ('<hs:sec xmlns:hs="' + hwpx.HS + '" xmlns:hp="' + hwpx.HP +
                            '"><hp:p><hp:run><hp:t>완료</hp:t></hp:run></hp:p></hs:sec>').encode()
        for bad_preview in (b"{{TITLE}}", bytes([0xff, 0xfe])):
            with self.assertRaises(hwpx.Invalid):
                hwpx.verify_filled(package(section=finished_section,
                                           extra={"Preview/PrvText.txt": bad_preview}))

    def test_single_preview_and_verify_cli_read_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            template, fields, output = root / "template.hwpx", root / "fields.json", root / "result.hwpx"
            source = package()
            template.write_bytes(source)
            fields.write_text(json.dumps({"TITLE": "예제"}), encoding="utf-8")
            command = [sys.executable, str(SCRIPT)]
            preview = subprocess.run(command + ["fill-preview", str(template), "--fields", str(fields)],
                                     capture_output=True)
            self.assertEqual(preview.returncode, 0, preview.stderr)
            self.assertEqual(sorted(p.name for p in root.iterdir()), ["fields.json", "template.hwpx"])
            expected = json.loads(preview.stdout)["documentSha256"]
            filled = subprocess.run(command + ["fill", str(template), "--fields", str(fields),
                                               "--out", str(output)], capture_output=True)
            self.assertEqual(filled.returncode, 0, filled.stderr)
            original = output.read_bytes()
            verify = command + ["fill-verify", str(output)]
            checked = subprocess.run(verify + ["--sha256", expected, "--template", str(template),
                                               "--fields", str(fields)], capture_output=True)
            self.assertEqual(checked.returncode, 0, checked.stderr)
            self.assertTrue(json.loads(checked.stdout)["inputRebuildMatched"])
            self.assertNotEqual(subprocess.run(verify + ["--fields", str(fields)],
                                               capture_output=True).returncode, 0)
            for invalid in ('null', '{"TITLE":"a","TITLE":"b"}', '{"TITLE":"다른 값"}'):
                fields.write_text(invalid, encoding="utf-8")
                failed = subprocess.run(verify + ["--template", str(template), "--fields", str(fields)],
                                        capture_output=True)
                self.assertNotEqual(failed.returncode, 0)
                self.assertEqual(failed.stdout, b"")
            self.assertEqual(template.read_bytes(), source)
            self.assertEqual(output.read_bytes(), original)
            self.assertEqual(sorted(p.name for p in root.iterdir()), ["fields.json", "result.hwpx", "template.hwpx"])

    def test_csv_batch_template_and_json_equivalence(self):
        section = ('<hs:sec xmlns:hs="' + hwpx.HS + '" xmlns:hp="' + hwpx.HP +
                   '"><hp:p><hp:run><hp:t>{{TITLE}} {{RECIPIENT}}</hp:t></hp:run></hp:p></hs:sec>').encode()
        template = package(section=section)
        header = hwpx.batch_template(template)
        self.assertEqual(header, b"\xef\xbb\xbfref,RECIPIENT,TITLE\r\n")
        self.assertEqual(hwpx.batch_template(template), header)
        raw = header + 'Q-001,00123,"한글, ""인용"""\r\nQ-002,,=1+1\r\n'.encode()
        expected = {"records": [
            {"ref": "Q-001", "fields": {"RECIPIENT": "00123", "TITLE": '한글, "인용"'}},
            {"ref": "Q-002", "fields": {"RECIPIENT": "", "TITLE": "=1+1"}},
        ]}
        self.assertEqual(hwpx.parse_batch_csv(raw), expected)
        self.assertEqual(hwpx.build_batch(template, hwpx.parse_batch_csv(raw)),
                         hwpx.build_batch(template, expected))
        with self.assertRaises(hwpx.Invalid):
            hwpx.parse_batch_csv(header)
        for invalid_template in (package(extra={"Preview/PrvImage.png": b"x"}),
                                 package(extra={"Preview/PrvText.txt": b"{{UNKNOWN}}"}),
                                 package(extra={"META-INF/signatures.xml": b"<sig/>"})):
            with self.assertRaises(hwpx.Invalid):
                hwpx.batch_template(invalid_template)

    def test_csv_batch_validation_rejects_unsafe_or_ambiguous_rows(self):
        bad = [
            b"", b"TITLE,ref\nx,A\n", b"ref,title\nA,x\n",
            b"ref,TITLE,TITLE\nA,x,x\n", b"ref,TITLE\nA\n",
            b"ref,TITLE\nA,x,extra\n", b"ref,TITLE\n\n",
            b"ref,TITLE\nA,x\na,y\n", b"ref,TITLE\n../escape,x\n",
            b'ref,TITLE\nA,"open\n', b'ref,TITLE\nA,"x"junk\n',
            b'ref,TITLE\nA,"line\nbreak"\n', b"ref,TITLE\nA,\x00\n",
            b"ref,TITLE\nA,\xff\n", b"ref,TITLE\nA,{{OTHER}}\n",
            b"ref,TITLE\nA," + b"x" * 1001,
            b"ref,TITLE\n" + b"".join(("R" + str(i) + ",x\n").encode() for i in range(21)),
            b"x" * (hwpx.MAX_BATCH_INPUT + 1),
        ]
        for item in bad:
            with self.subTest(sample=item[:60]), self.assertRaises(hwpx.Invalid):
                hwpx.parse_batch_csv(item)
        good = b"ref,TITLE\n" + b"".join(("R" + str(i) + ",x\n").encode() for i in range(20))
        self.assertEqual(len(hwpx.parse_batch_csv(good)["records"]), 20)
        # A schema-valid CSV still has to match the actual template.
        with self.assertRaises(hwpx.Invalid):
            hwpx.build_batch(package(), hwpx.parse_batch_csv(b"ref,OTHER\nA,x\n"))

    def test_csv_batch_cli_template_preview_create_verify_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            template, records, out = root / "template.hwpx", root / "records.csv", root / "batch.zip"
            source = package()
            template.write_bytes(source)
            command = [sys.executable, str(SCRIPT)]
            make_header = command + ["batch-template", str(template), "--out", str(records)]
            created = subprocess.run(make_header, capture_output=True)
            self.assertEqual(created.returncode, 0, created.stderr)
            header = records.read_bytes()
            self.assertEqual(json.loads(created.stdout)["csvSha256"], hashlib.sha256(header).hexdigest())
            self.assertNotEqual(subprocess.run(make_header, capture_output=True).returncode, 0)
            self.assertEqual(records.read_bytes(), header)
            records.write_bytes(header + "A,예제\r\nB,다른 예제\r\n".encode())
            args = [str(template), "--records-csv", str(records)]
            preview = subprocess.run(command + ["batch-preview", *args], capture_output=True)
            self.assertEqual(preview.returncode, 0, preview.stderr)
            self.assertFalse(out.exists())
            create = command + ["batch", *args, "--out", str(out)]
            saved = subprocess.run(create, capture_output=True)
            self.assertEqual(saved.returncode, 0, saved.stderr)
            self.assertEqual(json.loads(saved.stdout), json.loads(preview.stdout))
            archive = out.read_bytes()
            verify = command + ["batch-verify", str(out)]
            checked = subprocess.run(verify + ["--template", str(template), "--records-csv", str(records)],
                                     capture_output=True)
            self.assertEqual(checked.returncode, 0, checked.stderr)
            self.assertTrue(json.loads(checked.stdout)["inputRebuildMatched"])
            self.assertNotEqual(subprocess.run(verify + ["--records-csv", str(records)],
                                               capture_output=True).returncode, 0)
            self.assertNotEqual(subprocess.run(command + ["batch-preview", *args, "--records", str(records)],
                                               capture_output=True).returncode, 0)
            records.write_bytes(header + b"A,x\nB,\x00\n")
            fresh = root / "invalid.zip"
            failed = subprocess.run(command + ["batch", *args, "--out", str(fresh)], capture_output=True)
            self.assertNotEqual(failed.returncode, 0)
            self.assertFalse(fresh.exists())
            self.assertEqual(out.read_bytes(), archive)
            self.assertEqual(template.read_bytes(), source)

    def test_batch_verify_rejects_rehashed_unfilled_preview(self):
        raw, _ = hwpx.build_batch(package(), {"records": [{"ref": "A", "fields": {"TITLE": "x"}}]})
        section = ('<hs:sec xmlns:hs="' + hwpx.HS + '" xmlns:hp="' + hwpx.HP +
                   '"><hp:p><hp:run><hp:t>완료</hp:t></hp:run></hp:p></hs:sec>').encode()
        unfinished = package(section=section, extra={"Preview/PrvText.txt": b"{{TITLE}}"})
        def rewrite(members):
            manifest = json.loads(members[0][1])
            manifest["documents"][0].update(bytes=len(unfinished), sha256=hashlib.sha256(unfinished).hexdigest())
            return [("manifest.json", json.dumps(manifest).encode()), (members[1][0], unfinished)]
        with self.assertRaises(hwpx.Invalid):
            hwpx.verify_batch(self.rewrite_batch(raw, rewrite))

    def test_batch_plan_binds_exact_zip_bytes_and_keeps_manifest_unchanged(self):
        source = package()
        records = {"records": [{"ref": "A", "fields": {"TITLE": "검토용 예제"}},
                               {"ref": "B", "fields": {"TITLE": "다른 예제"}}]}
        archive, manifest = hwpx.build_batch(source, records)
        plan = hwpx.plan_batch(source, records)
        self.assertEqual(plan, {"schemaVersion": 1,
                                "archiveSha256": hashlib.sha256(archive).hexdigest(),
                                "archiveBytes": len(archive), "manifest": manifest,
                                "outputWritten": False})
        self.assertEqual(hwpx.check_expected_output(archive, plan["archiveSha256"]), plan["archiveSha256"])
        self.assertIsNone(hwpx.check_expected_output(archive, None))
        with self.assertRaises(hwpx.PreviewMismatch):
            hwpx.check_expected_output(archive + b"changed", plan["archiveSha256"])
        for bad in ("", "A" * 64, "x" * 64, "0" * 63):
            with self.assertRaises(hwpx.Invalid):
                hwpx.check_expected_output(archive, bad)
        self.assertNotIn("검토용 예제", json.dumps(plan, ensure_ascii=False))
        with zipfile.ZipFile(io.BytesIO(archive)) as z:
            self.assertEqual(json.loads(z.read("manifest.json")), manifest)
        reordered = {"records": list(reversed(records["records"]))}
        self.assertNotEqual(hwpx.plan_batch(source, reordered)["archiveSha256"], plan["archiveSha256"])

    def test_reviewed_single_fill_cli_rejects_changed_input_before_writing(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            template, fields, out = root / "template.hwpx", root / "fields.json", root / "out.hwpx"
            source = package()
            template.write_bytes(source)
            fields.write_text('{"TITLE":"원본"}', encoding="utf-8")
            cmd = [sys.executable, str(SCRIPT)]
            preview = subprocess.run(cmd + ["fill-preview", str(template), "--fields", str(fields)],
                                     capture_output=True)
            self.assertEqual(preview.returncode, 0, preview.stderr)
            digest = json.loads(preview.stdout)["documentSha256"]
            create = cmd + ["fill", str(template), "--fields", str(fields), "--out", str(out),
                            "--expect-sha256", digest]
            fields.write_text('{"TITLE":"변경"}', encoding="utf-8")
            failed = subprocess.run(create, capture_output=True)
            self.assertNotEqual(failed.returncode, 0)
            self.assertIn(b"reviewed SHA-256", failed.stderr)
            self.assertEqual(failed.stdout, b"")
            self.assertFalse(out.exists())
            fields.write_text('{"TITLE":"원본"}', encoding="utf-8")
            created = subprocess.run(create, capture_output=True)
            self.assertEqual(created.returncode, 0, created.stderr)
            result = json.loads(created.stdout)
            self.assertTrue(result["expectedOutputSha256Matched"])
            self.assertEqual(result["documentSha256"], digest)
            saved = out.read_bytes()
            self.assertEqual(hashlib.sha256(saved).hexdigest(), digest)
            self.assertNotEqual(subprocess.run(create, capture_output=True).returncode, 0)
            self.assertEqual(out.read_bytes(), saved)
            self.assertEqual(template.read_bytes(), source)
            bad = root / "bad.hwpx"
            failed = subprocess.run(cmd + ["fill", str(template), "--fields", str(fields), "--out", str(bad),
                                            "--expect-sha256", "bad"], capture_output=True)
            self.assertNotEqual(failed.returncode, 0)
            self.assertFalse(bad.exists())

    def test_reviewed_batch_cli_rejects_stale_csv_template_and_order(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            template, records, out = root / "template.hwpx", root / "records.csv", root / "out.zip"
            source = package()
            template.write_bytes(source)
            csv_data = b"ref,TITLE\r\nA,one\r\nB,two\r\n"
            records.write_bytes(csv_data)
            command = [sys.executable, str(SCRIPT)]
            args = [str(template), "--records-csv", str(records)]
            planned = subprocess.run(command + ["batch-plan", *args], capture_output=True)
            self.assertEqual(planned.returncode, 0, planned.stderr)
            plan = json.loads(planned.stdout)
            self.assertFalse(plan["outputWritten"])
            self.assertFalse(out.exists())
            digest = plan["archiveSha256"]
            create = command + ["batch", *args, "--out", str(out), "--expect-sha256", digest]
            for changed in (b"ref,TITLE\nA,changed\nB,two\n", b"ref,TITLE\nB,two\nA,one\n"):
                records.write_bytes(changed)
                failed = subprocess.run(create, capture_output=True)
                self.assertNotEqual(failed.returncode, 0)
                self.assertIn(b"reviewed SHA-256", failed.stderr)
                self.assertFalse(out.exists())
            records.write_bytes(csv_data)
            template.write_bytes(package(extra={"note.txt": b"changed template"}))
            self.assertNotEqual(subprocess.run(create, capture_output=True).returncode, 0)
            self.assertFalse(out.exists())
            template.write_bytes(source)
            created = subprocess.run(create, capture_output=True)
            self.assertEqual(created.returncode, 0, created.stderr)
            saved = out.read_bytes()
            result = json.loads(created.stdout)
            self.assertTrue(result["expectedOutputSha256Matched"])
            self.assertEqual(result["archiveSha256"], digest)
            self.assertEqual(hashlib.sha256(saved).hexdigest(), digest)
            self.assertEqual(len(saved), plan["archiveBytes"])
            self.assertTrue(hwpx.verify_batch(saved, digest)["expectedArchiveSha256Matched"])
            self.assertNotEqual(subprocess.run(create, capture_output=True).returncode, 0)
            self.assertEqual(out.read_bytes(), saved)

    def table_fixture(self):
        body = (
            '<hp:p paraPrIDRef="2" styleIDRef="4"><hp:run charPrIDRef="8"><hp:t>{{TITLE}}</hp:t></hp:run>'
            '<hp:run charPrIDRef="9"><hp:tbl rowCnt="1" colCnt="2"><hp:tr>'
            '<hp:tc borderFillIDRef="6"><hp:subList><hp:p paraPrIDRef="3"><hp:run charPrIDRef="7">'
            '<hp:t>{{ITEM}} / {{ITEM}}</hp:t></hp:run><hp:linesegarray/>'
            '<hp:run><hp:tbl rowCnt="1" colCnt="1"><hp:tr><hp:tc>'
            '<hp:subList><hp:p><hp:run><hp:t>{{NESTED}}</hp:t></hp:run></hp:p></hp:subList>'
            '<hp:cellAddr rowAddr="0" colAddr="0"/><hp:cellSpan rowSpan="1" colSpan="1"/>'
            '</hp:tc></hp:tr></hp:tbl></hp:run></hp:p></hp:subList>'
            '<hp:cellAddr rowAddr="0" colAddr="0"/><hp:cellSpan rowSpan="1" colSpan="1"/>'
            '</hp:tc><hp:tc borderFillIDRef="5"><hp:subList><hp:p><hp:run charPrIDRef="11">'
            '<hp:t>PRIVATE-UNCHANGED-TEXT</hp:t></hp:run><hp:linesegarray/></hp:p></hp:subList>'
            '<hp:cellAddr rowAddr="0" colAddr="1"/><hp:cellSpan rowSpan="1" colSpan="1"/>'
            '</hp:tc></hp:tr></hp:tbl></hp:run><hp:linesegarray/></hp:p>'
        )
        section = ('<hs:sec xmlns:hs="' + hwpx.HS + '" xmlns:hp="' + hwpx.HP +
                   '">' + body + '</hs:sec>').encode()
        return package(section=section)

    def test_field_map_reports_nested_cells_and_style_refs_without_text(self):
        raw = self.table_fixture()
        result = hwpx.field_map(raw)
        self.assertEqual(result, hwpx.field_map(raw))
        self.assertEqual(result["templateSha256"], hashlib.sha256(raw).hexdigest())
        self.assertEqual(result["placeholderCounts"], {"TITLE": 1, "ITEM": 2, "NESTED": 1})
        self.assertEqual(result["unsupportedPlaceholderCounts"], {})
        self.assertFalse(result["outputWritten"])
        self.assertFalse(result["renderingVerified"])
        self.assertFalse(result["schemaValidated"])
        self.assertFalse(result["locationsTruncated"])
        self.assertEqual(result["locationCount"], 3)
        self.assertEqual(result["returnedLocationCount"], 3)
        section = result["sections"][0]
        self.assertEqual(section["section"], "Contents/section0.xml")
        self.assertEqual((section["paragraphCount"], section["tableCount"], section["cellCount"]), (4, 2, 3))
        title, item, nested = section["locations"]
        self.assertEqual(title, {"field": "TITLE", "count": 1, "paragraphOrdinal": 1,
                                 "paragraphStyleRef": 2, "styleRef": 4, "runOrdinal": 1,
                                 "characterStyleRef": 8, "cell": None})
        self.assertEqual(item["field"], "ITEM")
        self.assertEqual(item["count"], 2)
        self.assertEqual(item["paragraphOrdinal"], 2)
        self.assertEqual(item["paragraphStyleRef"], 3)
        self.assertEqual(item["characterStyleRef"], 7)
        self.assertEqual(item["cell"], {"tableOrdinal": 1, "cellOrdinal": 1,
                                       "rowIndex": 0, "columnIndex": 0, "rowSpan": 1, "columnSpan": 1})
        self.assertEqual(nested["paragraphOrdinal"], 3)
        self.assertEqual(nested["cell"]["tableOrdinal"], 2)
        self.assertEqual(nested["cell"]["cellOrdinal"], 1)
        self.assertNotIn("PRIVATE-UNCHANGED-TEXT", json.dumps(result))

    def test_table_fill_preserves_cells_structure_and_unedited_paragraph(self):
        raw = self.table_fixture()
        filled, info = hwpx.fill(raw, {"TITLE": "제목", "ITEM": "한글 & 값", "NESTED": "<중첩>"})
        self.assertEqual(info["replacements"], {"TITLE": 1, "ITEM": 2, "NESTED": 1})
        with zipfile.ZipFile(io.BytesIO(filled)) as archive:
            doc = hwpx.parse_xml(archive.read("Contents/section0.xml"))
            try:
                cells = doc.getElementsByTagNameNS(hwpx.HP, "tc")
                self.assertEqual(len(cells), 3)
                self.assertEqual(cells[0].getAttribute("borderFillIDRef"), "6")
                self.assertEqual(cells[2].getAttribute("borderFillIDRef"), "5")
                self.assertEqual(hwpx.text_content(cells[0]), "한글 & 값 / 한글 & 값<중첩>")
                self.assertEqual(hwpx.text_content(cells[1]), "<중첩>")
                self.assertEqual(hwpx.text_content(cells[2]), "PRIVATE-UNCHANGED-TEXT")
                self.assertEqual(len(cells[2].getElementsByTagNameNS(hwpx.HP, "linesegarray")), 1)
                self.assertEqual(len(cells[0].getElementsByTagNameNS(hwpx.HP, "linesegarray")), 0)
                self.assertEqual(cells[2].getElementsByTagNameNS(hwpx.HP, "cellAddr")[0].getAttribute("colAddr"), "1")
                self.assertEqual(cells[0].getElementsByTagNameNS(hwpx.HP, "run")[0].getAttribute("charPrIDRef"), "7")
            finally:
                doc.unlink()
        self.assertEqual(hwpx.field_map(filled)["locationCount"], 0)

    def test_field_map_bounds_locations_and_reports_unsupported_fields(self):
        section = ('<hs:sec xmlns:hs="' + hwpx.HS + '" xmlns:hp="' + hwpx.HP + '">'
                   '<hp:p><hp:run charPrIDRef="PRIVATE-ATTRIBUTE"><hp:t>{{TITLE}} {{OTHER}}</hp:t></hp:run>'
                   '<hp:run><hp:t>{{SP</hp:t></hp:run><hp:run><hp:t>LIT}}</hp:t></hp:run></hp:p>'
                   '<hp:p><hp:run><hp:t>{{TITLE}}</hp:t></hp:run></hp:p></hs:sec>').encode()
        raw = package(section=section, extra={"Contents/section1.xml": section})
        with patch.object(hwpx, "MAX_FIELD_MAP_LOCATIONS", 2):
            result = hwpx.field_map(raw)
        self.assertEqual(result["placeholderCounts"], {"TITLE": 4, "OTHER": 2})
        self.assertEqual(result["unsupportedPlaceholderCounts"], {"SPLIT": 2})
        self.assertEqual(result["locationCount"], 6)
        self.assertEqual(result["returnedLocationCount"], 2)
        self.assertTrue(result["locationsTruncated"])
        self.assertEqual(result["sections"][1]["locations"], [])
        self.assertIsNone(result["sections"][0]["locations"][0]["characterStyleRef"])
        self.assertNotIn("PRIVATE-ATTRIBUTE", json.dumps(result))
        with self.assertRaises(hwpx.Invalid):
            hwpx.fill(raw, {"TITLE": "x", "OTHER": "y", "SPLIT": "z"})

    def test_field_map_cli_is_read_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            template = root / "template.hwpx"
            raw = self.table_fixture()
            template.write_bytes(raw)
            completed = subprocess.run([sys.executable, str(SCRIPT), "field-map", str(template)],
                                       capture_output=True)
            self.assertEqual(completed.returncode, 0, completed.stderr)
            self.assertEqual(json.loads(completed.stdout), hwpx.field_map(raw))
            self.assertEqual(template.read_bytes(), raw)
            self.assertEqual(list(root.iterdir()), [template])

    def split_fixture(self, middle=None, suffix=""):
        body = ('<hp:p paraPrIDRef="3"><hp:run charPrIDRef="7"><hp:t>앞 {{TI</hp:t></hp:run>'
                + (middle if middle is not None else
                   '<hp:run charPrIDRef="7"><hp:t>TL</hp:t></hp:run><hp:run charPrIDRef="7"><hp:t>E}} 뒤 {{TI</hp:t></hp:run>'
                   '<hp:run charPrIDRef="7"><hp:t>TLE}}!</hp:t></hp:run>')
                + '<hp:linesegarray/></hp:p>'
                + '<hp:p><hp:run charPrIDRef="9"><hp:t>그대로</hp:t></hp:run><hp:linesegarray/></hp:p>'
                + suffix)
        section = ('<hs:sec xmlns:hs="' + hwpx.HS + '" xmlns:hp="' + hwpx.HP + '">'
                   + body + '</hs:sec>').encode()
        return package(section=section)

    def test_normalize_same_style_split_tokens_keeps_text_runs_and_styles(self):
        raw = self.split_fixture()
        self.assertEqual(hwpx.inspect(raw)["unsupportedPlaceholderCounts"], {"TITLE": 2})
        with self.assertRaises(hwpx.Invalid):
            hwpx.fill(raw, {"TITLE": "예제"})
        repaired, summary = hwpx.normalize_template(raw)
        self.assertEqual(hwpx.normalize_template(raw), (repaired, summary))
        self.assertEqual(summary["normalizedPlaceholderCounts"], {"TITLE": 2})
        self.assertEqual(summary["placeholderCounts"], {"TITLE": 2})
        self.assertEqual(summary["unsupportedPlaceholderCounts"], {})
        self.assertEqual(summary["sourceSha256"], hashlib.sha256(raw).hexdigest())
        self.assertEqual(summary["normalizedSha256"], hashlib.sha256(repaired).hexdigest())
        self.assertFalse(summary["renderingVerified"])
        with zipfile.ZipFile(io.BytesIO(raw)) as original, zipfile.ZipFile(io.BytesIO(repaired)) as archive:
            before = hwpx.parse_xml(original.read("Contents/section0.xml"))
            after = hwpx.parse_xml(archive.read("Contents/section0.xml"))
            try:
                old_paragraphs = before.getElementsByTagNameNS(hwpx.HP, "p")
                paragraphs = after.getElementsByTagNameNS(hwpx.HP, "p")
                self.assertEqual(hwpx.text_content(old_paragraphs[0]), hwpx.text_content(paragraphs[0]))
                self.assertEqual(hwpx.text_content(paragraphs[0]), "앞 {{TITLE}} 뒤 {{TITLE}}!")
                runs = paragraphs[0].getElementsByTagNameNS(hwpx.HP, "run")
                self.assertEqual(len(runs), 4)
                self.assertTrue(all(r.getAttribute("charPrIDRef") == "7" for r in runs))
                self.assertEqual(len(paragraphs[0].getElementsByTagNameNS(hwpx.HP, "linesegarray")), 0)
                self.assertEqual(len(paragraphs[1].getElementsByTagNameNS(hwpx.HP, "linesegarray")), 1)
                self.assertEqual(paragraphs[1].toxml(), old_paragraphs[1].toxml())
                self.assertEqual(archive.read("Contents/header.xml"), original.read("Contents/header.xml"))
                self.assertEqual(archive.read("Preview/PrvText.txt"), original.read("Preview/PrvText.txt"))
            finally:
                before.unlink()
                after.unlink()
        filled, info = hwpx.fill(repaired, {"TITLE": "한글 & 값"})
        self.assertEqual(info["replacements"], {"TITLE": 2})
        self.assertTrue(hwpx.verify_filled(filled)["basicPackageChecksPassed"])
        self.assertEqual(hwpx.batch_template(repaired), b"\xef\xbb\xbfref,TITLE\r\n")
        with self.assertRaises(hwpx.Invalid):
            hwpx.normalize_template(repaired)

    def test_normalize_rejects_mixed_styles_controls_and_partially_repairable_templates(self):
        for middle in (
            '<hp:run charPrIDRef="8"><hp:t>TLE}}</hp:t></hp:run>',
            '<hp:run><hp:t>TLE}}</hp:t></hp:run>',
            '<hp:run charPrIDRef="7"><hp:ctrl/><hp:t>TLE}}</hp:t></hp:run>',
            '<hp:ctrl/><hp:run charPrIDRef="7"><hp:t>TLE}}</hp:t></hp:run>',
            '<hp:run charPrIDRef="7"><hp:t>TL<hp:mark/>E}}</hp:t></hp:run>',
            '<hp:run charPrIDRef="7" other="1"><hp:t>TLE}}</hp:t></hp:run>',
            '<hp:run charPrIDRef="7"><hp:t xml:space="preserve">TLE}}</hp:t></hp:run>',
        ):
            with self.subTest(middle=middle), self.assertRaises(hwpx.Invalid):
                hwpx.normalize_template(self.split_fixture(middle))
        unsupported = ('<hp:p><hp:run charPrIDRef="1"><hp:t>{{OT</hp:t></hp:run>'
                       '<hp:run charPrIDRef="2"><hp:t>HER}}</hp:t></hp:run></hp:p>')
        with self.assertRaises(hwpx.Invalid):
            hwpx.normalize_template(self.split_fixture(suffix=unsupported))

    def test_normalize_cli_requires_reviewed_digest_and_preserves_inputs(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            template, out = root / "source.hwpx", root / "normalized.hwpx"
            source = self.split_fixture()
            template.write_bytes(source)
            command = [sys.executable, str(SCRIPT)]
            preview = subprocess.run(command + ["normalize-preview", str(template)], capture_output=True)
            self.assertEqual(preview.returncode, 0, preview.stderr)
            result = json.loads(preview.stdout)
            self.assertFalse(result["outputWritten"])
            self.assertEqual(list(root.iterdir()), [template])
            create = command + ["normalize-template", str(template), "--out", str(out)]
            self.assertNotEqual(subprocess.run(create, capture_output=True).returncode, 0)
            self.assertNotEqual(subprocess.run(create + ["--expect-sha256", "0" * 64],
                                               capture_output=True).returncode, 0)
            self.assertFalse(out.exists())
            approved = create + ["--expect-sha256", result["normalizedSha256"]]
            saved = subprocess.run(approved, capture_output=True)
            self.assertEqual(saved.returncode, 0, saved.stderr)
            self.assertTrue(json.loads(saved.stdout)["outputWritten"])
            self.assertTrue(json.loads(saved.stdout)["expectedOutputSha256Matched"])
            original_output = out.read_bytes()
            self.assertEqual(hashlib.sha256(original_output).hexdigest(), result["normalizedSha256"])
            self.assertNotEqual(subprocess.run(approved, capture_output=True).returncode, 0)
            self.assertEqual(out.read_bytes(), original_output)
            self.assertEqual(template.read_bytes(), source)

    def grid_fixture(self, rows, row_count="2", column_count="2", extra=None):
        body = ('<hp:p><hp:run><hp:tbl rowCnt="' + row_count + '" colCnt="' + column_count
                + '">' + "".join("<hp:tr>" + "".join(row) + "</hp:tr>" for row in rows)
                + '</hp:tbl></hp:run></hp:p>')
        section = ('<hs:sec xmlns:hs="' + hwpx.HS + '" xmlns:hp="' + hwpx.HP + '">'
                   + body + '</hs:sec>').encode()
        return package(section=section, extra=extra)

    @staticmethod
    def grid_cell(r, c, rs=1, cs=1, text="PRIVATE-GRID-CONTENT"):
        return ('<hp:tc><hp:subList><hp:p><hp:run><hp:t>' + text
                + '</hp:t></hp:run></hp:p></hp:subList><hp:cellAddr rowAddr="' + str(r)
                + '" colAddr="' + str(c) + '"/><hp:cellSpan rowSpan="' + str(rs)
                + '" colSpan="' + str(cs) + '"/></hp:tc>')

    def test_table_check_merged_cells_and_nested_tables(self):
        cell = self.grid_cell
        raw = self.grid_fixture([[cell(0, 0, 2, 1), cell(0, 1)], [cell(1, 1)]])
        checked = hwpx.table_check(raw)
        self.assertTrue(checked["declaredGridChecksPassed"])
        self.assertEqual(checked["passedTableCount"], 1)
        self.assertEqual(checked["issueCount"], 0)
        self.assertEqual(checked["documentSha256"], hashlib.sha256(raw).hexdigest())
        self.assertFalse(checked["outputWritten"])
        self.assertFalse(checked["schemaValidated"])
        self.assertFalse(checked["renderingVerified"])
        self.assertNotIn("PRIVATE-GRID-CONTENT", json.dumps(checked))
        grid = checked["tables"][0]
        self.assertEqual(grid["gridSlots"], 4)
        self.assertEqual(grid["directCellCount"], 3)
        self.assertEqual(grid["uncoveredSlots"], 0)
        self.assertTrue(grid["coverageChecked"])
        nested = hwpx.table_check(self.table_fixture())
        self.assertEqual(nested["tableCount"], 2)
        self.assertEqual(nested["passedTableCount"], 2)
        self.assertEqual([t["directCellCount"] for t in nested["tables"]], [2, 1])
        self.assertTrue(nested["declaredGridChecksPassed"])
        no_tables = hwpx.table_check(package())
        self.assertEqual(no_tables["tableCount"], 0)
        self.assertFalse(no_tables["declaredGridChecksPassed"])

    def test_table_check_overlap_gaps_and_invalid_geometry(self):
        cell = self.grid_cell
        # First merged cell covers the full first row. The next overlaps it;
        # the second row lacks column 1.
        overlap = hwpx.table_check(self.grid_fixture([[cell(0, 0, 1, 2), cell(0, 1)], [cell(1, 0)]]))
        self.assertFalse(overlap["declaredGridChecksPassed"])
        self.assertEqual(overlap["issueCounts"], {"overlapping-cell-span": 1, "uncovered-grid-slots": 1})
        self.assertEqual(overlap["tables"][0]["uncoveredSlots"], 1)
        self.assertEqual(overlap["tables"][0]["overlappingCellCount"], 1)
        cases = [
            ([[cell(0, 0, 3, 1)], [cell(1, 1)]], "2", "2", "cell-outside-declared-grid"),
            ([[cell(0, 0, 0, 1)], [cell(1, 1)]], "2", "2", "invalid-cell-address-or-span"),
            ([[cell(1, 0)], [cell(1, 1)]], "2", "2", "cell-row-address-mismatch"),
            ([[cell(0, 0)]], "2", "2", "declared-row-count-mismatch"),
            ([[cell(0, 0)]], "PRIVATE-ATTRIBUTE", "2", "invalid-table-dimensions"),
            ([[], []], "2", "2", "no-direct-table-cells"),
            ([[cell(0, 0).replace("<hp:cellAddr", '<hp:cellAddr rowAddr="0" colAddr="0"/><hp:cellAddr')], [cell(1, 1)]],
             "2", "2", "invalid-cell-address-or-span"),
        ]
        for rows, rc, cc, expected in cases:
            with self.subTest(code=expected):
                result = hwpx.table_check(self.grid_fixture(rows, rc, cc))
                self.assertFalse(result["declaredGridChecksPassed"])
                self.assertIn(expected, result["issueCounts"])
                self.assertFalse(result["tables"][0]["coverageChecked"])
                self.assertIsNone(result["tables"][0]["uncoveredSlots"])
                self.assertNotIn("PRIVATE-ATTRIBUTE", json.dumps(result))

    def test_table_check_bounded_work_and_report_truncation(self):
        cell = self.grid_cell
        giant = hwpx.table_check(self.grid_fixture([[cell(0, 0)]], "2147483647", "2147483647"))
        self.assertIn("grid-review-work-limit", giant["issueCounts"])
        self.assertFalse(giant["tables"][0]["coverageChecked"])
        repeated = self.grid_fixture([[cell(0, 0, 1, 2)] * 10, [cell(1, 0)]])
        with patch.object(hwpx, "MAX_TABLE_GRID_WORK", 10):
            limited = hwpx.table_check(repeated)
        self.assertEqual(limited["issueCounts"], {"grid-review-work-limit": 1})
        self.assertIsNone(limited["tables"][0]["overlappingCellCount"])
        with patch.object(hwpx, "MAX_DOCUMENT_GRID_WORK", 8):
            result = hwpx.table_check(self.table_fixture())
        self.assertTrue(result["tables"][0]["declaredGridChecksPassed"])
        # Outer table costs 4 visits, nested costs 2, so both fit 8.
        self.assertTrue(result["tables"][1]["declaredGridChecksPassed"])
        with patch.object(hwpx, "MAX_DOCUMENT_GRID_WORK", 4):
            result = hwpx.table_check(self.table_fixture())
        self.assertTrue(result["tables"][0]["declaredGridChecksPassed"])
        self.assertIn("grid-review-work-limit", result["tables"][1]["issueCounts"])
        with patch.object(hwpx, "MAX_TABLE_REPORT_ROWS", 1), patch.object(hwpx, "MAX_TABLE_ISSUES", 1):
            report = hwpx.table_check(self.table_fixture())
            self.assertTrue(report["tablesTruncated"])
            self.assertEqual(report["tableCount"], 2)
            self.assertEqual(report["passedTableCount"], 2)
            errors = hwpx.table_check(repeated)
        self.assertTrue(errors["issuesTruncated"])
        self.assertEqual(len(errors["issues"]), 1)
        self.assertEqual(errors["issueCounts"]["overlapping-cell-span"], 9)

    def test_table_check_cli_strict_and_read_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "template.hwpx"
            raw = self.grid_fixture([[self.grid_cell(0, 0, 2, 2)], []])
            source.write_bytes(raw)
            command = [sys.executable, str(SCRIPT), "table-check", str(source)]
            valid = subprocess.run(command + ["--strict"], capture_output=True)
            self.assertEqual(valid.returncode, 0, valid.stderr)
            self.assertEqual(json.loads(valid.stdout), hwpx.table_check(raw))
            self.assertEqual(source.read_bytes(), raw)
            bad = self.grid_fixture([[self.grid_cell(0, 0)], [self.grid_cell(1, 0)]])
            source.write_bytes(bad)
            strict = subprocess.run(command + ["--strict"], capture_output=True)
            default = subprocess.run(command, capture_output=True)
            self.assertEqual(strict.returncode, 1)
            self.assertEqual(default.returncode, 0)
            self.assertEqual(json.loads(strict.stdout), json.loads(default.stdout))
            self.assertEqual(json.loads(strict.stdout)["issueCounts"], {"uncovered-grid-slots": 1})
            self.assertEqual(source.read_bytes(), bad)
            self.assertEqual(list(root.iterdir()), [source])

    def table_gate_fixture(self, valid):
        cell = self.grid_cell
        rows = [[cell(0, 0, 1, 2, "{{TITLE}}")], [cell(1, 0, 1, 2 if valid else 1)]]
        return self.grid_fixture(rows)

    def test_table_gate_single_bytes_and_no_table_compatibility(self):
        fields = {"TITLE": "가명 예제"}
        raw = self.table_gate_fixture(True)
        before, default = hwpx.fill(raw, fields)
        after, gated = hwpx.fill(raw, fields, check_tables=True)
        self.assertEqual(before, after)
        self.assertNotIn("tableGate", default)
        expected = {"status": "passed", "tableCount": 1, "passedTableCount": 1,
                    "documentSha256": hashlib.sha256(after).hexdigest()}
        self.assertEqual(gated["tableGate"], expected)
        self.assertEqual(hwpx.preview_fill(raw, fields, check_tables=True)["tableGate"], expected)
        self.assertEqual(hwpx.verify_filled(after, template=raw, fields=fields,
                                           check_tables=True)["tableGate"], expected)
        self.assertNotIn(fields["TITLE"], json.dumps(gated, ensure_ascii=False))
        no_table, summary = hwpx.fill(package(), fields, check_tables=True)
        self.assertEqual(summary["tableGate"]["status"], "not-applicable")
        self.assertEqual(summary["tableGate"]["tableCount"], 0)
        self.assertEqual(hwpx.verify_filled(no_table, check_tables=True)["tableGate"]["status"],
                         "not-applicable")
        self.assertFalse(hwpx.table_check(no_table)["declaredGridChecksPassed"])

    def test_table_gate_fails_closed_on_invalid_geometry_and_work_limits(self):
        fields = {"TITLE": "가명 예제"}
        raw = self.table_gate_fixture(False)
        legacy, _ = hwpx.fill(raw, fields)
        for call in (lambda: hwpx.fill(raw, fields, check_tables=True),
                     lambda: hwpx.preview_fill(raw, fields, check_tables=True),
                     lambda: hwpx.verify_filled(legacy, check_tables=True),
                     lambda: hwpx.verify_filled(legacy, template=raw, fields=fields, check_tables=True)):
            with self.assertRaises(hwpx.TableGateFailure):
                call()
        with patch.object(hwpx, "MAX_DOCUMENT_GRID_WORK", 1):
            with self.assertRaises(hwpx.TableGateFailure):
                hwpx.fill(self.table_gate_fixture(True), fields, check_tables=True)

    def test_table_gate_batch_keeps_archive_and_manifest_and_checks_each_member(self):
        records = {"records": [{"ref": "A", "fields": {"TITLE": "one"}},
                               {"ref": "B", "fields": {"TITLE": "two"}}]}
        source = self.table_gate_fixture(True)
        archive, manifest = hwpx.build_batch(source, records)
        checked_archive, checked_manifest = hwpx.build_batch(source, records, check_tables=True)
        self.assertEqual((archive, manifest), (checked_archive, checked_manifest))
        expected = {"status": "passed", "checkedDocumentCount": 2,
                    "tableFreeDocumentsAllowed": True}
        self.assertEqual(hwpx.plan_batch(source, records, check_tables=True)["tableGate"], expected)
        self.assertEqual(hwpx.verify_batch(archive, template=source, envelope=records,
                                           check_tables=True)["tableGate"], expected)
        self.assertNotIn("tableGate", manifest)
        bad_template = self.table_gate_fixture(False)
        bad_archive, _ = hwpx.build_batch(bad_template, records)
        with self.assertRaises(hwpx.TableGateFailure):
            hwpx.build_batch(bad_template, records, check_tables=True)
        with self.assertRaises(hwpx.TableGateFailure):
            hwpx.plan_batch(bad_template, records, check_tables=True)
        with self.assertRaises(hwpx.TableGateFailure):
            hwpx.verify_batch(bad_archive, check_tables=True)
        # Valid hashes alone are insufficient, even when only the last member
        # contains invalid geometry and the manifest is self-consistent.
        bad_document, _ = hwpx.fill(bad_template, records["records"][1]["fields"])
        def rewrite(members):
            metadata = json.loads(members[0][1])
            metadata["documents"][1].update(bytes=len(bad_document), sha256=hashlib.sha256(bad_document).hexdigest())
            return [("manifest.json", json.dumps(metadata).encode()), members[1],
                    (members[2][0], bad_document)]
        mixed = self.rewrite_batch(archive, rewrite)
        self.assertTrue(hwpx.verify_batch(mixed)["manifestIntegrityVerified"])
        with self.assertRaises(hwpx.TableGateFailure):
            hwpx.verify_batch(mixed, check_tables=True)

    def test_table_gate_normalization_preserves_optional_policy(self):
        for valid in (True, False):
            # Add a separate section with a table to the split-token fixture.
            split = hwpx.load_package(self.split_fixture())["Contents/section0.xml"]
            table = hwpx.load_package(self.table_gate_fixture(valid))["Contents/section0.xml"]
            table = table.replace(b"{{TITLE}}", b"static")
            source = package(section=split, extra={"Contents/section1.xml": table})
            normalized, _ = hwpx.normalize_template(source)
            if valid:
                checked, result = hwpx.normalize_template(source, check_tables=True)
                self.assertEqual(checked, normalized)
                self.assertEqual(result["tableGate"]["status"], "passed")
            else:
                with self.assertRaises(hwpx.TableGateFailure):
                    hwpx.normalize_template(source, check_tables=True)

    def test_table_gate_cli_prevents_output_and_retains_legacy_commands(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            template, fields, records = root / "template.hwpx", root / "fields.json", root / "records.csv"
            out, archive = root / "out.hwpx", root / "out.zip"
            bad = self.table_gate_fixture(False)
            template.write_bytes(bad)
            fields.write_text('{"TITLE":"example"}', encoding="utf-8")
            records.write_bytes(b"ref,TITLE\r\nA,one\r\nB,two\r\n")
            command = [sys.executable, str(SCRIPT)]
            single = [str(template), "--fields", str(fields)]
            batch = [str(template), "--records-csv", str(records)]
            for args in (["fill-preview", *single], ["fill", *single, "--out", str(out)],
                         ["batch-preview", *batch], ["batch-plan", *batch],
                         ["batch", *batch, "--out", str(archive)]):
                failed = subprocess.run(command + args + ["--check-tables"], capture_output=True)
                self.assertEqual(failed.returncode, 1, failed.stderr)
                self.assertIn(b"table grid review failed", failed.stderr)
                self.assertEqual(failed.stdout, b"")
                self.assertFalse(out.exists())
                self.assertFalse(archive.exists())
            self.assertEqual(template.read_bytes(), bad)
            for args in (["fill", *single, "--out", str(out)], ["batch", *batch, "--out", str(archive)]):
                legacy = subprocess.run(command + args, capture_output=True)
                self.assertEqual(legacy.returncode, 0, legacy.stderr)
                self.assertNotIn("tableGate", json.loads(legacy.stdout))
            for action, path in (("fill-verify", out), ("batch-verify", archive)):
                failed = subprocess.run(command + [action, str(path), "--check-tables"], capture_output=True)
                self.assertEqual(failed.returncode, 1)
                self.assertIn(b"table grid review failed", failed.stderr)
            out.unlink()
            archive.unlink()
            valid = self.table_gate_fixture(True)
            template.write_bytes(valid)
            preview = subprocess.run(command + ["fill-preview", *single, "--check-tables"], capture_output=True)
            self.assertEqual(preview.returncode, 0, preview.stderr)
            digest = json.loads(preview.stdout)["documentSha256"]
            created = subprocess.run(command + ["fill", *single, "--out", str(out),
                                                "--check-tables", "--expect-sha256", digest], capture_output=True)
            self.assertEqual(created.returncode, 0, created.stderr)
            self.assertEqual(json.loads(created.stdout)["tableGate"]["documentSha256"], digest)
            planned = subprocess.run(command + ["batch-plan", *batch, "--check-tables"], capture_output=True)
            self.assertEqual(planned.returncode, 0, planned.stderr)
            digest = json.loads(planned.stdout)["archiveSha256"]
            created = subprocess.run(command + ["batch", *batch, "--out", str(archive),
                                                "--check-tables", "--expect-sha256", digest], capture_output=True)
            self.assertEqual(created.returncode, 0, created.stderr)
            self.assertEqual(json.loads(created.stdout)["tableGate"]["checkedDocumentCount"], 2)
            self.assertEqual(hashlib.sha256(archive.read_bytes()).hexdigest(), digest)
            for action, path in (("fill-verify", out), ("batch-verify", archive)):
                verified = subprocess.run(command + [action, str(path), "--check-tables"], capture_output=True)
                self.assertEqual(verified.returncode, 0, verified.stderr)
                self.assertEqual(json.loads(verified.stdout)["tableGate"]["status"], "passed")
            self.assertEqual(template.read_bytes(), valid)

if __name__ == "__main__":
    unittest.main()
