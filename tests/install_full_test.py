# SPDX-License-Identifier: Apache-2.0
"""Install the complete library into an isolated destination and execute helpers there.
No external agent application, model, official API or real user data is involved.
"""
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
from bundle import load_catalog

class FullInstallTests(unittest.TestCase):
    def test_complete_library_install_and_local_execution(self):
        version, catalog = load_catalog(ROOT)
        names = [row["name"] for row in catalog]
        node = shutil.which("node")
        self.assertIsNotNone(node, "Node.js 22+ is required for complete install validation")
        fixtures = {}
        for file in ("helpers", "v02", "v03", "v07", "v12"):
            rows = json.loads((ROOT / "tests/fixtures" / (file + ".json")).read_text(encoding="utf-8"))
            for row in rows:
                self.assertNotIn(row["skill"], fixtures)
                fixtures[row["skill"]] = row
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / "isolated-skills"
            plan = install.install(ROOT, dest, names, [], False)
            self.assertFalse(dest.exists())
            self.assertEqual(len(plan["skills"]), len(names))
            self.assertTrue(all(row["status"] == "new" for row in plan["skills"]))
            result = install.install(ROOT, dest, names, [], True)
            self.assertEqual(set(result["created"]), set(names))
            verified = install.verify(ROOT, dest, names, [])
            self.assertTrue(verified["allIdentical"])
            self.assertEqual(verified["version"], version)
            self.assertEqual(set(p.name for p in dest.iterdir()), set(names))
            helper_count = 0
            for row in catalog:
                name = row["name"]
                folder = dest / name
                self.assertTrue((folder / "SKILL.md").is_file())
                self.assertTrue((folder / "LICENSE").is_file())
                self.assertTrue((folder / "NOTICE").is_file())
                if row["status"] == "helper-preview":
                    helper_count += 1
                    fixture = fixtures[name]
                    with self.subTest(skill=name):
                        command = [node, str(folder / row["helper"])]
                        payload = json.dumps(fixture["input"], ensure_ascii=False).encode("utf-8")
                        proc = subprocess.run(command, cwd=folder, input=payload, capture_output=True, timeout=20)
                        self.assertEqual(proc.returncode, 0, proc.stderr.decode("utf-8", errors="replace"))
                        self.assertEqual(json.loads(proc.stdout), fixture["expected"])
                        invalid = subprocess.run(command, cwd=folder, input=json.dumps(fixture["invalid"], ensure_ascii=False).encode("utf-8"), capture_output=True, timeout=20)
                        self.assertNotEqual(invalid.returncode, 0)
                        self.assertEqual(invalid.stdout, b"")
            self.assertEqual(helper_count, len(fixtures))
            for name, script in (
                ("kr-business-status", "scripts/status.mjs"),
                ("kr-law-search", "scripts/lookup.mjs"),
                ("kr-public-holidays", "scripts/lookup.mjs"),
            ):
                folder = dest / name
                payload = (folder / "assets/example.json").read_bytes()
                proc = subprocess.run([node, str(folder / script), "--dry-run"], cwd=folder,
                                      input=payload, capture_output=True, timeout=20)
                self.assertEqual(proc.returncode, 0, proc.stderr.decode("utf-8", errors="replace"))
                self.assertFalse(json.loads(proc.stdout)["networkCalled"])
            for name, script, executable in (
                ("kr-hwpx-document", "scripts/hwpx.py", sys.executable),
                ("kr-privacy-audit", "scripts/inspect-project.mjs", node)
            ):
                folder = dest / name
                proc = subprocess.run([executable, str(folder / script), "--help"], cwd=folder, capture_output=True, timeout=20)
                self.assertEqual(proc.returncode, 0, proc.stderr.decode("utf-8", errors="replace"))
            self.assertTrue(install.verify(ROOT, dest, names, [])["allIdentical"])
            self.assertEqual(install.install(ROOT, dest, names, [], True)["created"], [])

if __name__ == "__main__":
    unittest.main()
