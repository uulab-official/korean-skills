import importlib.util
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import install
from bundle import Invalid

class InstallationTests(unittest.TestCase):
    def test_plan_apply_verify_and_repeat(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / "skills"
            result = install.install(ROOT, dest, ["kr-korean-currency"], [], False)
            self.assertFalse(dest.exists())
            self.assertEqual(result["skills"][0]["status"], "new")
            installed = install.install(ROOT, dest, ["kr-korean-currency"], [], True)
            self.assertEqual(installed["created"], ["kr-korean-currency"])
            self.assertTrue((dest / "kr-korean-currency/SKILL.md").is_file())
            self.assertTrue((dest / "kr-korean-currency/LICENSE").is_file())
            self.assertTrue(install.verify(ROOT, dest, ["kr-korean-currency"], [])["allIdentical"])
            self.assertEqual(install.install(ROOT, dest, ["kr-korean-currency"], [], True)["created"], [])

    def test_pack_deduplicates_and_conflict_never_overwrites(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            local = dest / "kr-privacy-audit"
            local.mkdir()
            (local / "SKILL.md").write_text("local edits", encoding="utf-8")
            plan = install.install(ROOT, dest, ["kr-privacy-audit"], ["app-launch"], False)
            self.assertEqual(len(plan["skills"]), 10)
            self.assertEqual(plan["conflicts"], 1)
            with self.assertRaises(Invalid):
                install.install(ROOT, dest, [], ["app-launch"], True)
            self.assertEqual((local / "SKILL.md").read_text(encoding="utf-8"), "local edits")
            self.assertEqual([p.name for p in dest.iterdir()], ["kr-privacy-audit"])

    def test_tamper_detection_and_case_collision(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            install.install(ROOT, dest, ["kr-korean-currency"], [], True)
            (dest / "kr-korean-currency/extra.txt").write_text("extra", encoding="utf-8")
            self.assertFalse(install.verify(ROOT, dest, ["kr-korean-currency"], [])["allIdentical"])
            (dest / "KR-KOREAN-CSV").mkdir()
            self.assertEqual(install.install(ROOT, dest, ["kr-korean-csv"], [], False)["conflicts"], 1)

    def test_invalid_selection_and_unsafe_destination(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / "skills"
            for skills, packs in (([], []), (["../secret"], []), ([], ["unknown"])):
                with self.assertRaises(Invalid):
                    install.install(ROOT, dest, skills, packs, True)
            self.assertFalse(dest.exists())
            with self.assertRaises(Invalid):
                install.install(ROOT, ROOT / "skills", ["kr-korean-currency"], [], True)

    def test_symlink_conflict(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            dest = root / "dest"
            outside = root / "outside"
            dest.mkdir()
            outside.mkdir()
            try:
                (dest / "kr-korean-currency").symlink_to(outside, target_is_directory=True)
            except OSError:
                if os.name == "nt":
                    self.skipTest("Symlinks not available")
                raise
            self.assertEqual(install.install(ROOT, dest, ["kr-korean-currency"], [], False)["conflicts"], 1)
            self.assertEqual(list(outside.iterdir()), [])

if __name__ == "__main__":
    unittest.main()
