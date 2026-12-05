# SPDX-License-Identifier: Apache-2.0
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import install
import migrate
from bundle import Invalid, load_catalog, skill_files

OLD = ["kr-korean-currency", "kr-hwpx-document", "kr-korean-csv"]
SELECTED = OLD + ["kr-seller-profit"]

class MigrationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name).resolve()
        self.previous = self.base / "previous"
        self.original = self.base / "installed"
        self.target = self.base / "staged"
        self.previous.mkdir()
        for name in ("LICENSE", "NOTICE"):
            shutil.copyfile(ROOT / name, self.previous / name)
        _, catalog = load_catalog(ROOT)
        subset = [r for r in catalog if r["name"] in OLD]
        (self.previous / "catalog.json").write_text(
            json.dumps({"version": "0.0.1", "skills": subset}, ensure_ascii=False), encoding="utf-8")
        (self.previous / "packs.json").write_text(
            json.dumps({"schemaVersion": 1, "packs": [{"id": "old", "skills": OLD}]}), encoding="utf-8")
        for name in OLD:
            shutil.copytree(ROOT / "skills" / name, self.previous / "skills" / name,
                            ignore=shutil.ignore_patterns("__pycache__"))
        guide = self.previous / "skills/kr-korean-currency/SKILL.md"
        guide.write_text(guide.read_text(encoding="utf-8") + "\nPrevious synthetic guide.\n", encoding="utf-8")
        install.install(self.previous, self.original, OLD[:2], [], True)
        (self.original / "third-party").mkdir()
        (self.original / "third-party/notes.txt").write_text("KEEP", encoding="utf-8")

    def snapshot(self):
        return {p.relative_to(self.original).as_posix(): p.read_bytes()
                for p in self.original.rglob("*") if p.is_file() and not p.is_symlink()}

    def plan(self, names=SELECTED, dest=None):
        return migrate.prepare_migration(ROOT, self.previous, self.original,
                                         dest or self.target, names)[2]

    def stage(self, digest, names=SELECTED, dest=None):
        return migrate.stage_migration(ROOT, self.previous, self.original,
                                       dest or self.target, names, expected_hash=digest)

    def test_plan_stage_preserves_original_and_does_not_copy_third_party(self):
        before = self.snapshot()
        plan = self.plan()
        self.assertFalse(self.target.exists())
        states = {r["skill"]: r for r in plan["skills"]}
        self.assertEqual(states["kr-korean-currency"]["state"], "upgrade-available")
        self.assertIn("SKILL.md", states["kr-korean-currency"]["changesFromPreviousSource"]["changed"])
        self.assertEqual(states["kr-hwpx-document"]["state"], "unchanged")
        self.assertEqual(states["kr-korean-csv"]["state"], "not-installed")
        self.assertEqual(states["kr-seller-profit"]["state"], "new-skill")
        self.assertEqual(plan["otherTopLevelEntriesNotCopied"], 1)
        self.assertEqual(plan["conflicts"], 0)
        self.assertEqual(plan, self.plan())
        report = self.stage(plan["planHash"])
        self.assertTrue(report["stagedFilesMatchCurrentSource"])
        self.assertEqual(set(report["staged"]), set(SELECTED))
        self.assertTrue(install.verify(ROOT, self.target, SELECTED, [])["allIdentical"])
        self.assertFalse((self.target / "third-party").exists())
        self.assertEqual(before, self.snapshot())
        self.assertFalse(report["activationPerformed"])
        with self.assertRaises(Invalid):
            self.stage(plan["planHash"])

    def test_modified_installed_skill_blocks_staging_and_plan_change_is_detected(self):
        plan = self.plan()
        path = self.original / "kr-korean-currency/SKILL.md"
        path.write_text("user edits", encoding="utf-8")
        before = self.snapshot()
        changed = self.plan()
        self.assertEqual(changed["conflicts"], 1)
        self.assertNotEqual(plan["planHash"], changed["planHash"])
        for digest in (plan["planHash"], changed["planHash"], "bad"):
            with self.assertRaises(Invalid):
                self.stage(digest)
        self.assertFalse(self.target.exists())
        self.assertEqual(before, self.snapshot())

    def test_plan_binds_selection_destination_and_previous_source(self):
        plan = self.plan()
        for names, dest in ((OLD, self.target), (SELECTED, self.base / "other-stage")):
            with self.assertRaises(Invalid):
                self.stage(plan["planHash"], names, dest)
        self.assertFalse(self.target.exists())
        self.assertFalse((self.base / "other-stage").exists())
        selected = self.plan(["kr-korean-currency"])
        self.assertEqual(selected["recognizedInstalledSkillsNotSelected"], ["kr-hwpx-document"])
        guide = self.previous / "skills/kr-hwpx-document/SKILL.md"
        guide.write_text(guide.read_text(encoding="utf-8") + "\nChanged baseline\n", encoding="utf-8")
        with self.assertRaises(Invalid):
            self.stage(plan["planHash"])

    def test_already_current_is_distinct_from_old_baseline(self):
        skill = self.original / "kr-korean-currency"
        shutil.rmtree(skill)
        install.install(ROOT, self.original, ["kr-korean-currency"], [], True)
        row = next(r for r in self.plan()["skills"] if r["skill"] == "kr-korean-currency")
        self.assertEqual(row["state"], "already-current")

    def test_case_collision_and_unsafe_or_overlapping_directories(self):
        (self.base / "STAGED").mkdir()
        with self.assertRaises(Invalid):
            self.plan()
        (self.base / "STAGED").rmdir()
        for dest in (self.original, self.original / "nested", self.previous / "nested", ROOT / "skills"):
            with self.assertRaises(Invalid):
                self.plan(dest=dest)
        with self.assertRaises(Invalid):
            migrate.prepare_migration(ROOT, ROOT, self.original, self.target, SELECTED)
        (self.original / "KR-KOREAN-CSV").mkdir()
        self.assertEqual(self.plan()["conflicts"], 1)

    def test_portable_legal_files_must_match_root(self):
        folder = self.previous / "skills/kr-korean-csv"
        for name in ("LICENSE", "NOTICE"):
            shutil.copyfile(self.previous / name, folder / name)
        self.assertIn("SKILL.md", skill_files(self.previous, "kr-korean-csv"))
        self.assertNotIn("LICENSE", skill_files(self.previous, "kr-korean-csv"))
        (folder / "NOTICE").write_text("altered", encoding="utf-8")
        with self.assertRaises(Invalid):
            skill_files(self.previous, "kr-korean-csv")

    def test_cli_all_and_migration_plan_hash(self):
        cmd = [sys.executable, str(ROOT / "scripts/install.py"), "plan",
               "--dest", str(self.target), "--all"]
        p = subprocess.run(cmd, capture_output=True, timeout=30)
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertEqual(len(json.loads(p.stdout)["skills"]), len(load_catalog(ROOT)[1]))
        self.assertFalse(self.target.exists())
        self.assertNotEqual(subprocess.run(cmd + ["--skill", OLD[0]], capture_output=True, timeout=30).returncode, 0)
        common = ["--previous-source", str(self.previous), "--installed", str(self.original),
                  "--dest", str(self.target), "--skill", OLD[0]]
        cmd = [sys.executable, str(ROOT / "scripts/migrate.py")]
        plan = subprocess.run(cmd + ["plan"] + common, capture_output=True, timeout=30)
        self.assertEqual(plan.returncode, 0, plan.stderr)
        digest = json.loads(plan.stdout)["planHash"]
        stage = subprocess.run(cmd + ["stage"] + common + ["--plan-hash", digest], capture_output=True, timeout=30)
        self.assertEqual(stage.returncode, 0, stage.stderr)
        self.assertTrue(json.loads(stage.stdout)["stagedFilesMatchCurrentSource"])

if __name__ == "__main__":
    unittest.main()
