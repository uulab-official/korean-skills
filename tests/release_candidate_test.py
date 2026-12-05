# SPDX-License-Identifier: Apache-2.0
import copy
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import bundle
import release_candidate as release

SHA = "a" * 40
RUN = 12345
ATTEMPT = 1
def ci():
    run = {"id": RUN, "run_attempt": ATTEMPT, "head_sha": SHA,
           "head_branch": "main", "event": "push", "path": release.WORKFLOW,
           "repository": {"full_name": release.REPO}, "head_repository": {"full_name": release.REPO},
           "status": "completed", "conclusion": "success"}
    jobs = [{"name": name, "id": i + 1, "run_id": RUN, "run_attempt": ATTEMPT,
             "head_sha": SHA, "status": "completed", "conclusion": "success"}
            for i, name in enumerate(sorted(release.REQUIRED_JOBS))]
    return run, jobs

class ReleaseTests(unittest.TestCase):
    def test_ci_exact_commit_and_required_job_gate(self):
        run, jobs = ci()
        result = release.validate_ci(run, jobs, SHA, RUN, ATTEMPT)
        self.assertEqual(len(result), 12)
        self.assertEqual({r["name"] for r in result}, release.REQUIRED_JOBS)
        for key, value in [
            ("head_sha", "b"*40), ("head_branch", "feature"), ("event", "pull_request"),
            ("path", ".github/workflows/other.yml"), ("run_attempt", 2),
            ("repository", {"full_name": "fork/korean-skills"}),
            ("head_repository", {"full_name": "fork/korean-skills"}),
            ("conclusion", "failure"),
        ]:
            with self.subTest(key=key):
                with self.assertRaises(release.Invalid):
                    release.validate_ci({**run, key: value}, jobs, SHA, RUN, ATTEMPT)
        for mutated in (jobs[:-1], jobs + jobs[:1],
                        [{**jobs[0], "conclusion": "failure"}, *jobs[1:]],
                        [{**jobs[0], "head_sha": "b"*40}, *jobs[1:]],
                        [{**jobs[0], "run_attempt": 2}, *jobs[1:]],
                        [{**jobs[0], "status": "in_progress"}, *jobs[1:]]):
            with self.assertRaises(release.Invalid):
                release.validate_ci(run, mutated, SHA, RUN, ATTEMPT)
        active = {**run, "status": "in_progress", "conclusion": None}
        with self.assertRaises(release.Invalid):
            release.validate_ci(active, jobs, SHA, RUN, ATTEMPT)
        self.assertEqual(len(release.validate_ci(active, jobs, SHA, RUN, ATTEMPT, True)), 12)
        with self.assertRaises(release.Invalid):
            release.validate_ci({**run, "conclusion": "failure"}, jobs, SHA, RUN, ATTEMPT, True)

    def test_prepare_rebuild_verify_and_download_comparison(self):
        run, jobs = ci()
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            dist, out = base / "dist", base / "release"
            bundle.build(ROOT, dist)
            result = release.prepare(ROOT, dist, out, run, jobs, SHA, RUN, ATTEMPT)
            self.assertEqual(result["skills"], 74)
            self.assertEqual(result["archives"], 75)
            self.assertEqual(len(result["assets"]), 78)
            self.assertTrue(result["bundleRebuildMatched"])
            self.assertFalse(result["publisherAuthenticationPerformedByThisTool"])
            self.assertFalse(result["modelEvaluationsVerified"])
            self.assertFalse(result["liveApiTestsVerified"])
            self.assertEqual((out / release.VERIFIER).read_bytes(), bundle.checked_file(ROOT / "scripts/bundle.py"))
            verification = release.verify_assets(out)
            self.assertTrue(verification["integrityVerified"])
            self.assertFalse(verification["proofFilePresent"])
            # A proof file's presence is never reported as authentication.
            (out / release.PROOF).write_text("synthetic not a signature", encoding="utf-8")
            self.assertTrue(release.verify_assets(out)["proofFilePresent"])
            self.assertFalse(release.verify_assets(out)["publisherAuthenticationPerformedByThisTool"])
            downloaded = base / "downloaded"
            shutil.copytree(out, downloaded)
            release.same_files(out, downloaded)
            with self.assertRaises(release.Invalid):
                release.prepare(ROOT, dist, out, run, jobs, SHA, RUN, ATTEMPT)
            (downloaded / release.VERIFIER).write_bytes(b"tampered")
            with self.assertRaises(release.Invalid):
                release.same_files(out, downloaded)
            with self.assertRaises(release.Invalid):
                release.verify_assets(downloaded)
            receipt = out / release.RECEIPT
            original = receipt.read_bytes()
            data = json.loads(original)
            for mutation in ("job", "claim", "path", "duplicate"):
                changed = copy.deepcopy(data)
                if mutation == "job":
                    changed["requiredJobs"].pop()
                elif mutation == "claim":
                    changed["domainExpertReviewVerified"] = True
                elif mutation == "path":
                    changed["assets"][0]["name"] = "../escape"
                else:
                    changed["assets"].append(changed["assets"][0])
                receipt.write_text(json.dumps(changed), encoding="utf-8")
                with self.assertRaises(release.Invalid):
                    release.verify_assets(out)
            receipt.write_bytes(original)
            (out / "unexpected.txt").write_text("unexpected", encoding="utf-8")
            with self.assertRaises(release.Invalid):
                release.verify_assets(out)

    def test_request_and_failure_leave_no_candidate(self):
        run, jobs = ci()
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            dist, out = base / "dist", base / "release"
            bundle.build(ROOT, dist)
            with self.assertRaises(release.Invalid):
                release.prepare(ROOT, dist, out, run, jobs[:-1], SHA, RUN, ATTEMPT)
            self.assertFalse(out.exists())
            archive = next(dist.glob("kr-*.zip"))
            archive.write_bytes(archive.read_bytes() + b"x")
            with self.assertRaises(release.Invalid):
                release.prepare(ROOT, dist, out, run, jobs, SHA, RUN, ATTEMPT)
            self.assertFalse(out.exists())
            source = base / "source"
            source.mkdir()
            self.assertIsNone(release.request(source, require_match=False))
            for name in ("catalog.json", "package.json", "release-request.json"):
                shutil.copyfile(ROOT / name, source / name)
            self.assertEqual(release.request(source)["version"], bundle.load_catalog(ROOT)[0])
            request_path = source / "release-request.json"
            data = json.loads(request_path.read_bytes())
            data["version"] = "0.0.0"
            request_path.write_text(json.dumps(data), encoding="utf-8")
            self.assertIsNone(release.request(source, require_match=False))
            with self.assertRaises(release.Invalid):
                release.request(source)
            data["action"] = "publish"
            request_path.write_text(json.dumps(data), encoding="utf-8")
            with self.assertRaises(release.Invalid):
                release.request(source, require_match=False)

if __name__ == "__main__":
    unittest.main()
