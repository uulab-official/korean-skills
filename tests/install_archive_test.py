# SPDX-License-Identifier: Apache-2.0
import io
import json
import stat
import subprocess
import sys
import tempfile
import unittest
import warnings
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import bundle

NAME = "kr-demo"
VALID = {
    NAME + "/SKILL.md": b"---\nname: kr-demo\n---\n# Demo\n",
    NAME + "/LICENSE": b"Demo license",
    NAME + "/NOTICE": b"Demo notice",
    NAME + "/assets/example.json": b"{}\n",
}

def crafted(rows, compression=zipfile.ZIP_STORED):
    out = io.BytesIO()
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        with zipfile.ZipFile(out, "w") as z:
            for row in rows:
                name, data = row[:2]
                mode = row[2] if len(row) == 3 else stat.S_IFREG | 0o644
                info = zipfile.ZipInfo(name)
                # ZipInfo normalizes backslashes on Windows when constructed.
                # Preserve the malicious wire filename so every OS tests the same bytes.
                info.filename = name
                info.orig_filename = name
                info.create_system = 3
                info.external_attr = mode << 16
                info.compress_type = compression
                z.writestr(info, data)
    return out.getvalue()

class ArchiveTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name).resolve()
        self.archive = self.base / "example.zip"
        self.dest = self.base / "unpacked"

    def save(self, data):
        self.archive.write_bytes(data)
        return bundle.sha(data)

    def rejected(self, data):
        digest = self.save(data)
        # Isolate failures so a wrongly accepted entry cannot affect later cases.
        with tempfile.TemporaryDirectory(dir=self.base) as work:
            target = Path(work) / 'unpacked'
            with self.assertRaises((bundle.Invalid, zipfile.BadZipFile)):
                bundle.extract_archive(self.archive, digest, target)
            self.assertFalse(target.exists())

    def test_valid_archive_inspect_extract_and_exclusive_output(self):
        data = bundle.zip_bytes(VALID)
        digest = self.save(data)
        report, entries = bundle.inspect_archive(self.archive, digest.upper())
        self.assertEqual(report["kind"], "skill")
        self.assertEqual(report["skills"], [NAME])
        self.assertIsNone(report["version"])
        self.assertEqual(entries, VALID)
        self.assertEqual(report["archiveSha256"], digest)
        self.assertFalse(report["authenticityVerified"])
        self.assertFalse(report["scriptsExecuted"])
        self.assertFalse(self.dest.exists())
        output = bundle.extract_archive(self.archive, digest, self.dest)
        self.assertEqual(output["extractedFiles"], len(VALID))
        self.assertEqual({p.relative_to(self.dest).as_posix(): p.read_bytes()
                          for p in self.dest.rglob("*") if p.is_file()}, VALID)
        with self.assertRaises(bundle.Invalid):
            bundle.extract_archive(self.archive, digest, self.dest)

    def test_wrong_digest_and_case_colliding_destination_never_write(self):
        digest = self.save(bundle.zip_bytes(VALID))
        for value in ("x", "0" * 64, None):
            with self.assertRaises(bundle.Invalid):
                bundle.extract_archive(self.archive, value, self.dest)
        self.assertFalse(self.dest.exists())
        (self.base / "UNPACKED").mkdir()
        with self.assertRaises(bundle.Invalid):
            bundle.extract_archive(self.archive, digest, self.dest)
        self.assertEqual(list((self.base / "UNPACKED").iterdir()), [])

    def test_unsafe_paths_and_case_or_directory_collisions(self):
        for path in ("../outside.txt", "/outside.txt", "C:/outside.txt",
                     NAME + "/assets/../outside.txt", NAME + "/assets\\evil.txt",
                     NAME + "/assets/CON.txt", NAME + "/assets/LPT1.json",
                     NAME + "/assets/file.", NAME + "/assets/service-account.json",
                     NAME + "/assets/" + "x" * 101 + ".txt",
                     NAME + "/Assets/other.json", NAME + "/assets/EXAMPLE.JSON",
                     NAME + "/assets/example.json/child.txt"):
            with self.subTest(path=path):
                self.rejected(crafted([*VALID.items(), (path, b"x")]))
        self.rejected(crafted([*VALID.items(), (NAME + "/SKILL.md", b"duplicate")]))
        self.assertFalse((self.base / "outside.txt").exists())

    def test_unsupported_payloads_and_skill_layout(self):
        for extra in [
            (NAME + "/assets/link.txt", b"outside", stat.S_IFLNK | 0o777),
            (NAME + "/assets/image.png", b"fake image"),
            (NAME + "/assets/invalid.txt", b"\xff"),
            (NAME + "/assets/null.txt", b"\x00"),
            (NAME + "/assets/oversized.txt", b"x" * (bundle.MAX_FILE + 1)),
            (NAME + "/autorun.py", b"print(1)"),
            ("kr-other/SKILL.md", b"other"),
        ]:
            with self.subTest(extra=extra[0]):
                self.rejected(crafted([*VALID.items(), extra]))
        self.rejected(crafted(list(VALID.items()), zipfile.ZIP_DEFLATED))
        self.rejected(crafted([(p, b"---\nname: kr-other\n---\n" if p.endswith("SKILL.md") else d)
                               for p, d in VALID.items()]))
        self.rejected(crafted([(p, d) for p, d in VALID.items() if not p.endswith("NOTICE")]))

    def test_real_aggregate_catalog_and_all_standalone_archives(self):
        out = self.base / "dist"
        manifest = bundle.build(ROOT, out)
        self.assertTrue(bundle.verify(out)["integrityVerified"])
        aggregate = next(r for r in manifest["archives"] if r["skill"] is None)
        for row in manifest["archives"]:
            result, _ = bundle.inspect_archive(out / row["file"], row["sha256"])
            if row["skill"] is not None:
                self.assertEqual(result["skills"], [row["skill"]])
            else:
                self.assertEqual(result["version"], manifest["version"])
                self.assertEqual(len(result["skills"]), manifest["skillCount"])
        aggregate_path = out / aggregate["file"]
        result, entries = bundle.inspect_archive(aggregate_path, aggregate["sha256"])
        self.assertTrue(bundle.extract_archive(aggregate_path, aggregate["sha256"], self.dest)["extracted"])
        self.assertTrue((self.dest / "scripts/install.py").is_file())
        self.assertEqual((self.dest / "catalog.json").read_bytes(), entries["catalog.json"])
        # A matching supplied digest must not bypass structural validation.
        mutations = [
            {"rogue.py": b"print(1)"},
            {"skills/kr-unknown/SKILL.md": VALID[NAME + "/SKILL.md"]},
            {"skills/" + result["skills"][0] + "/LICENSE": b"bad license"},
            {"packs.json": b'{"schemaVersion":1,"packs":[{"id":"bad","skills":["kr-unknown"]}]}'},
        ]
        for i, patch in enumerate(mutations):
            changed = {**entries, **patch}
            data = bundle.zip_bytes(changed)
            digest = self.save(data)
            target = self.base / ("malformed-" + str(i))
            with self.assertRaises(bundle.Invalid):
                bundle.extract_archive(self.archive, digest, target)
            self.assertFalse(target.exists())

    def test_cli_works_from_only_trusted_bundle_script(self):
        # Inspect/extract do not depend on a checkout or its installed code.
        script = self.base / "bundle.py"
        script.write_bytes((ROOT / "scripts/bundle.py").read_bytes())
        digest = self.save(bundle.zip_bytes(VALID))
        cmd = [sys.executable, str(script)]
        args = ["--archive", str(self.archive), "--sha256", digest]
        result = subprocess.run(cmd + ["inspect"] + args, cwd=self.base,
                                capture_output=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(json.loads(result.stdout)["integrityVerified"])
        result = subprocess.run(cmd + ["extract"] + args + ["--dest", str(self.dest)],
                                cwd=self.base, capture_output=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout)["extractedFiles"], len(VALID))

if __name__ == "__main__":
    unittest.main()
