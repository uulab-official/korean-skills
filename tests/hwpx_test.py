import importlib.util
import io
import json
import subprocess
import sys
import tempfile
import unittest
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

if __name__ == "__main__":
    unittest.main()
