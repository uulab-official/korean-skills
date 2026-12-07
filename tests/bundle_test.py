import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("bundle", ROOT / "scripts/bundle.py")
bundle = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bundle)

class BundleTests(unittest.TestCase):
    def test_reproducibility_and_integrity(self):
        with tempfile.TemporaryDirectory() as tmp:
            a, b = Path(tmp) / "a", Path(tmp) / "b"
            m = bundle.build(ROOT, a)
            bundle.build(ROOT, b)
            self.assertEqual({p.name: p.read_bytes() for p in a.iterdir()},
                             {p.name: p.read_bytes() for p in b.iterdir()})
            result = bundle.verify(a)
            self.assertEqual(result["skills"], m["skillCount"])
            self.assertEqual(result["archives"], m["skillCount"] + 1)
            self.assertFalse(result["authenticityVerified"])
            with self.assertRaises(bundle.Invalid):
                bundle.build(ROOT, a)
            sample = a / m["archives"][0]["file"]
            sample.write_bytes(sample.read_bytes() + b"x")
            with self.assertRaises(bundle.Invalid):
                bundle.verify(a)

    def test_rejects_symlink_or_secret_asset(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            base = root / "skills/kr-test"
            (base / "assets").mkdir(parents=True)
            (base / "SKILL.md").write_text("test", encoding="utf-8")
            secret = base / "assets/service-account.json"
            secret.write_text("{}", encoding="utf-8")
            with self.assertRaises(bundle.Invalid):
                bundle.skill_files(root, "kr-test")
            secret.unlink()
            outside = root / "outside.txt"
            outside.write_text("x", encoding="utf-8")
            try:
                (base / "assets/link.txt").symlink_to(outside)
            except OSError:
                if os.name == "nt":
                    return
                raise
            with self.assertRaises(bundle.Invalid):
                bundle.skill_files(root, "kr-test")

    @unittest.skipUnless(shutil.which("node"), "Node is required for extracted helper execution")
    def test_all_extracted_helpers_run_independently(self):
        with tempfile.TemporaryDirectory() as tmp:
            temp = Path(tmp)
            dest = temp / "bundles"
            bundle.build(ROOT, dest)
            bundle.verify(dest)
            catalog = json.loads((ROOT / "catalog.json").read_text(encoding="utf-8"))
            fixtures = {}
            for path in sorted((ROOT / "tests/fixtures").glob("*.json")):
                rows = json.loads(path.read_text(encoding="utf-8"))
                if isinstance(rows, list):
                    for row in rows:
                        if isinstance(row, dict) and {"skill", "input", "expected"}.issubset(row):
                            fixtures[row["skill"]] = row
            for row in catalog["skills"]:
                name = row["name"]
                if row["status"] != "helper-preview":
                    continue
                with self.subTest(skill=name):
                    work = temp / "extract"
                    with zipfile.ZipFile(dest / (name + ".zip")) as z:
                        # The bundle has already passed strict path and integrity checks.
                        z.extractall(work)
                    skill = work / name
                    fixture = fixtures[name]
                    r = subprocess.run(["node", str(skill / row["helper"])],
                                       cwd=skill, input=json.dumps(fixture["input"], ensure_ascii=False).encode("utf-8"),
                                       capture_output=True, timeout=20)
                    self.assertEqual(r.returncode, 0, r.stderr.decode("utf-8", errors="replace"))
                    self.assertEqual(json.loads(r.stdout), fixture["expected"])
                    shutil.rmtree(work)
            # Specialized tools also work from their own standalone ZIPs.
            for name, command in (
                ("kr-business-status", ["node", "scripts/status.mjs", "--dry-run"]),
                ("kr-hwpx-document", [sys.executable, "scripts/hwpx.py", "--help"]),
                ("kr-privacy-audit", ["node", "scripts/inspect-project.mjs", "--help"]),
                ("kr-law-search", ["node", "scripts/lookup.mjs", "--dry-run"]),
                ("kr-public-holidays", ["node", "scripts/lookup.mjs", "--dry-run"])
            ):
                with zipfile.ZipFile(dest / (name + ".zip")) as z:
                    z.extractall(temp / "adapter")
                r = subprocess.run(command, cwd=temp / "adapter" / name,
                                   input=(temp / "adapter" / name / "assets/example.json").read_bytes()
                                   if name in ("kr-law-search", "kr-public-holidays") else b'{"businessNumbers":["0000000000"]}',
                                   capture_output=True, timeout=20)
                self.assertEqual(r.returncode, 0, r.stderr)
                if name in ("kr-business-status", "kr-law-search", "kr-public-holidays"):
                    self.assertFalse(json.loads(r.stdout)["networkCalled"])

    @unittest.skipUnless(shutil.which("node"), "Node is required for extracted MCP execution")
    def test_extracted_aggregate_cli_and_mcp(self):
        with tempfile.TemporaryDirectory() as tmp:
            temp = Path(tmp)
            dest = temp / "bundles"
            manifest = bundle.build(ROOT, dest)
            bundle.verify(dest)
            runtime = temp / "aggregate"
            aggregate = next(row for row in manifest["archives"] if row["skill"] is None)
            bundle.extract_archive(dest / aggregate["file"], aggregate["sha256"], runtime)
            cli = subprocess.run(["node", "scripts/ks.mjs", "search", "kr-korean-currency", "--json"],
                                 cwd=runtime, capture_output=True, timeout=20)
            self.assertEqual(cli.returncode, 0, cli.stderr)
            self.assertEqual(json.loads(cli.stdout)[0]["name"], "kr-korean-currency")
            meta = {"io.modelcontextprotocol/protocolVersion": "2026-07-28",
                    "io.modelcontextprotocol/clientCapabilities": {}}
            messages = [
                {"jsonrpc": "2.0", "id": 1, "method": "server/discover", "params": {"_meta": meta}},
                {"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {"_meta": meta}},
                {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {
                    "_meta": meta, "name": "kr_korean_currency", "arguments": {"won": 10000}}}
            ]
            payload = ("\n".join(json.dumps(r) for r in messages) + "\n").encode("utf-8")
            result = subprocess.run(["node", "scripts/mcp.mjs"], cwd=runtime, input=payload,
                                    capture_output=True, timeout=20)
            self.assertEqual(result.returncode, 0, result.stderr)
            responses = [json.loads(line) for line in result.stdout.splitlines()]
            self.assertEqual(len(responses), 3)
            self.assertEqual(len(responses[1]["result"]["tools"]), 44)
            self.assertEqual(responses[2]["result"]["structuredContent"]["koreanUnits"], "1만원")
            contract = subprocess.run(["node", "scripts/ks.mjs", "contract", "kr-korean-currency"],
                                      cwd=runtime, capture_output=True, timeout=20)
            self.assertEqual(contract.returncode, 0, contract.stderr)
            self.assertEqual(json.loads(contract.stdout)["mcpTool"], "kr_korean_currency")
            checked = subprocess.run(["node", "scripts/ks.mjs", "check-input", "kr-korean-currency"],
                                     cwd=runtime, input=b'{"won":10000}', capture_output=True, timeout=20)
            self.assertEqual(checked.returncode, 0, checked.stderr)
            self.assertTrue(json.loads(checked.stdout)["schemaMatches"])
            planned = subprocess.run(["node", "scripts/ks.mjs", "plan-workflow"],
                                     cwd=runtime, input=(runtime / "examples/plans/explicit.json").read_bytes(),
                                     capture_output=True, timeout=20)
            self.assertEqual(planned.returncode, 0, planned.stderr)
            self.assertEqual(json.loads(planned.stdout)["state"], "prepared-for-review")
            self.assertFalse(json.loads(planned.stdout)["executionPerformed"])
            plan_input = (runtime / "examples/plans/explicit.json").read_bytes()
            reviewed = subprocess.run(["node", "scripts/ks.mjs", "review-workflow"], cwd=runtime,
                                      input=plan_input, capture_output=True, timeout=20)
            self.assertEqual(reviewed.returncode, 0, reviewed.stderr)
            review = json.loads(reviewed.stdout)
            self.assertFalse(review["executionPerformed"])
            executed = subprocess.run(["node", "scripts/ks.mjs", "run-workflow", "--expect-sha256",
                                       review["reviewSha256"]], cwd=runtime, input=plan_input,
                                      capture_output=True, timeout=20)
            self.assertEqual(executed.returncode, 0, executed.stderr)
            result = json.loads(executed.stdout)
            self.assertEqual(result["summary"]["completed"], 2)
            self.assertEqual(result["steps"][0]["result"]["koreanUnits"], "1만 2500원")
            self.assertFalse(result["externalCallsPerformed"])
            bound_input = (runtime / "examples/plans/bound-quotation.json").read_bytes()
            reviewed = subprocess.run(["node", "scripts/ks.mjs", "review-workflow"], cwd=runtime,
                                      input=bound_input, capture_output=True, timeout=20)
            self.assertEqual(reviewed.returncode, 0, reviewed.stderr)
            executed = subprocess.run(["node", "scripts/ks.mjs", "run-workflow", "--expect-sha256",
                                       json.loads(reviewed.stdout)["reviewSha256"]], cwd=runtime,
                                      input=bound_input, capture_output=True, timeout=20)
            self.assertEqual(executed.returncode, 0, executed.stderr)
            bound = json.loads(executed.stdout)
            self.assertEqual(bound["steps"][1]["result"]["won"], 2200)
            self.assertTrue(bound["automaticDataBinding"])
            self.assertEqual(bound["summary"]["bindingAppliedCount"], 1)
            checked = subprocess.run(["node", "scripts/ks.mjs", "verify-workflow-result"],
                                     cwd=runtime, input=executed.stdout, capture_output=True, timeout=20)
            self.assertEqual(checked.returncode, 0, checked.stderr)
            receipt = json.loads(checked.stdout)
            self.assertTrue(receipt["stepHashesVerified"])
            self.assertFalse(receipt["executionAuthenticated"])
            self.assertEqual(receipt["summary"]["bindingAppliedCount"], 1)
            calendar = subprocess.run(["node", "scripts/ks.mjs", "holiday-business-days"], cwd=runtime,
                                      input=(runtime / "examples/calendar/holiday-business-days.json").read_bytes(),
                                      capture_output=True, timeout=20)
            self.assertEqual(calendar.returncode, 0, calendar.stderr)
            reviewed_calendar = json.loads(calendar.stdout)
            self.assertEqual(reviewed_calendar["result"]["workingDays"], 5)
            self.assertFalse(reviewed_calendar["networkCalled"])
            self.assertFalse(reviewed_calendar["calendarCoverageVerified"])
            law_review = subprocess.run(["node", "scripts/ks.mjs", "review-law-search"], cwd=runtime,
                                        input=(runtime / "examples/law/search-review.json").read_bytes(),
                                        capture_output=True, timeout=20)
            self.assertEqual(law_review.returncode, 0, law_review.stderr)
            law_data = json.loads(law_review.stdout)
            self.assertEqual(law_data["summary"]["recordCount"], 4)
            self.assertFalse(law_data["legalApplicabilityVerified"])
            business_review = subprocess.run(["node", "scripts/ks.mjs", "review-business-status"], cwd=runtime,
                                            input=(runtime / "examples/business/status-review.json").read_bytes(),
                                            capture_output=True, timeout=20)
            self.assertEqual(business_review.returncode, 0, business_review.stderr)
            business_data = json.loads(business_review.stdout)
            self.assertEqual(business_data["comparisonSummary"]["metadataChanged"], 1)
            self.assertEqual(business_data["comparisonSummary"]["reviewRequired"], 1)
            self.assertFalse(business_data["referenceIdentityVerified"])
            portfolio = subprocess.run(["node", "scripts/ks.mjs", "workflow", "seller-review"], cwd=runtime,
                                        input=(runtime / "examples/workflows/seller-portfolio.json").read_bytes(),
                                        capture_output=True, timeout=20)
            self.assertEqual(portfolio.returncode, 0, portfolio.stderr)
            self.assertEqual(json.loads(portfolio.stdout)["portfolio"]["base"]["profitBeforeTaxWon"], 75000)
            sensitivity = subprocess.run(["node", "scripts/ks.mjs", "workflow", "seller-review"], cwd=runtime,
                                          input=(runtime / "examples/workflows/seller-sensitivity.json").read_bytes(),
                                          capture_output=True, timeout=20)
            self.assertEqual(sensitivity.returncode, 0, sensitivity.stderr)
            changed = json.loads(sensitivity.stdout)["portfolio"]["scenarios"][0]
            self.assertEqual(changed["profitBeforeTaxWon"], 202000)
            self.assertEqual(changed["sensitivity"]["bridge"]["totalEffectWon"], 127000)
            goals = subprocess.run(["node", "scripts/ks.mjs", "workflow", "seller-review"], cwd=runtime,
                                    input=(runtime / "examples/workflows/seller-goals.json").read_bytes(),
                                    capture_output=True, timeout=20)
            self.assertEqual(goals.returncode, 0, goals.stderr)
            targets = json.loads(goals.stdout)["portfolio"]["goalPlans"]
            self.assertEqual(targets[1]["solution"]["bundles"], 12)
            self.assertEqual(targets[2]["solution"]["priceWon"], 21400)
            self.assertEqual(targets[3]["state"], "no-solution")
            payload = (runtime / "examples/workflows/pii-access-review.json").read_bytes()
            review = subprocess.run(["node", "scripts/ks.mjs", "workflow", "pii-access-review"],
                                    cwd=runtime, input=payload, capture_output=True, timeout=20)
            self.assertEqual(review.returncode, 0, review.stderr)
            self.assertEqual(json.loads(review.stdout)["summary"]["unexpectedAllow"], 1)

    @unittest.skipUnless(shutil.which("node"), "Node is required for extracted report execution")
    def test_extracted_aggregate_report_export(self):
        with tempfile.TemporaryDirectory() as tmp:
            temp = Path(tmp)
            dest = temp / "bundles"
            manifest = bundle.build(ROOT, dest)
            bundle.verify(dest)
            runtime = temp / "runtime"
            with zipfile.ZipFile(dest / ("korean-skills-v" + manifest["version"] + ".zip")) as z:
                z.extractall(runtime)
            for kind in ("seller-review", "launch-review", "calendar-review", "hr-review", "tax-prep-review", "pii-access-review"):
                out = temp / ("report-" + kind)
                payload = (runtime / "examples/reports" / (kind + ".json")).read_bytes()
                result = subprocess.run(["node", "scripts/ks.mjs", "report", kind, "--out", str(out)],
                                        cwd=runtime, input=payload, capture_output=True, timeout=20)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertTrue(json.loads(result.stdout)["integrityVerified"])
                verification = subprocess.run(["node", "scripts/ks.mjs", "verify-report", str(out)],
                                              cwd=runtime, capture_output=True, timeout=20)
                self.assertEqual(verification.returncode, 0, verification.stderr)
                self.assertFalse(json.loads(verification.stdout)["authenticityVerified"])
                self.assertTrue((out / "report.html").is_file())
                self.assertTrue((out / "evidence.csv").is_file())
            payroll_out = temp / "report-payroll"
            payroll_input = (runtime / "examples/reports/hr-payroll-review.json").read_bytes()
            result = subprocess.run(["node", "scripts/ks.mjs", "report", "hr-review", "--out", str(payroll_out)],
                                    cwd=runtime, input=payroll_input, capture_output=True, timeout=20)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertTrue(json.loads(result.stdout)["integrityVerified"])
            report = json.loads((payroll_out / "report.json").read_text(encoding="utf-8"))
            self.assertEqual(report["result"]["payrollReview"]["summary"]["differenceWon"], -10000)
            self.assertTrue((payroll_out / "payroll-lines.csv").is_file())
            attendance_out = temp / "report-attendance"
            attendance_input = (runtime / "examples/reports/hr-attendance-review.json").read_bytes()
            result = subprocess.run(["node", "scripts/ks.mjs", "report", "hr-review", "--out", str(attendance_out)],
                                    cwd=runtime, input=attendance_input, capture_output=True, timeout=20)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertTrue(json.loads(result.stdout)["integrityVerified"])
            report = json.loads((attendance_out / "report.json").read_text(encoding="utf-8"))
            self.assertEqual(report["result"]["attendanceReview"]["summary"]["differenceWon"], 20000)
            self.assertTrue((attendance_out / "attendance-pay.csv").is_file())
            vat_out = temp / "report-vat"
            vat_input = (runtime / "examples/reports/tax-vat-review.json").read_bytes()
            result = subprocess.run(["node", "scripts/ks.mjs", "report", "tax-prep-review", "--out", str(vat_out)],
                                    cwd=runtime, input=vat_input, capture_output=True, timeout=20)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertTrue(json.loads(result.stdout)["integrityVerified"])
            report = json.loads((vat_out / "report.json").read_text(encoding="utf-8"))
            vat_data = report["result"]["vatReview"]["summary"]
            self.assertEqual(vat_data["outputTaxWon"], 90000)
            self.assertIsNone(vat_data["netScenarioWon"])
            self.assertTrue((vat_out / "vat-documents.csv").is_file())
            cash_out = temp / "report-cash"
            cash_input = (runtime / "examples/reports/tax-cash-review.json").read_bytes()
            result = subprocess.run(["node", "scripts/ks.mjs", "report", "tax-prep-review", "--out", str(cash_out)],
                                    cwd=runtime, input=cash_input, capture_output=True, timeout=20)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertTrue(json.loads(result.stdout)["integrityVerified"])
            report = json.loads((cash_out / "report.json").read_text(encoding="utf-8"))
            cash = report["result"]["cashReview"]["summary"]
            self.assertEqual(cash["netMovementWon"], 800000)
            self.assertEqual(cash["unallocatedWon"], 150000)
            self.assertTrue((cash_out / "cash-ledger.csv").is_file())
            import_payload = (runtime / "examples/import/tax-csv.json").read_bytes()
            review = subprocess.run(["node", "scripts/ks.mjs", "review-tax-csv"],
                                    cwd=runtime, input=import_payload, capture_output=True, timeout=20)
            self.assertEqual(review.returncode, 0, review.stderr)
            digest = json.loads(review.stdout)["reviewSha256"]
            converted = subprocess.run(["node", "scripts/ks.mjs", "import-tax-csv", "--expect-sha256", digest],
                                       cwd=runtime, input=import_payload, capture_output=True, timeout=20)
            self.assertEqual(converted.returncode, 0, converted.stderr)
            self.assertEqual(json.loads(converted.stdout), json.loads(cash_input))

    @unittest.skipUnless(shutil.which("node"), "Node is required for extracted evaluation tools")
    def test_extracted_evaluation_kit(self):
        with tempfile.TemporaryDirectory() as tmp:
            temp = Path(tmp)
            dest = temp / "bundles"
            manifest = bundle.build(ROOT, dest)
            bundle.verify(dest)
            runtime = temp / "runtime"
            with zipfile.ZipFile(dest / ("korean-skills-v" + manifest["version"] + ".zip")) as z:
                z.extractall(runtime)
            result = subprocess.run(["node", "scripts/evaluate.mjs", "summary"], cwd=runtime,
                                    capture_output=True, timeout=20)
            self.assertEqual(result.returncode, 0, result.stderr)
            summary = json.loads(result.stdout)
            self.assertEqual(summary["scenarios"], 296)
            self.assertFalse(summary["modelEvaluationsExecuted"])
            packet = subprocess.run(["node", "scripts/evaluate.mjs", "packet", "kr-seller-profit:positive"],
                                    cwd=runtime, capture_output=True, timeout=20)
            self.assertEqual(packet.returncode, 0, packet.stderr)
            self.assertIn("20000", json.loads(packet.stdout)["prompt"])
            self.assertNotIn("fixture", json.loads(packet.stdout))

    def test_extracted_aggregate_installer(self):
        with tempfile.TemporaryDirectory() as tmp:
            temp = Path(tmp)
            dest = temp / "bundles"
            manifest = bundle.build(ROOT, dest)
            bundle.verify(dest)
            runtime = temp / "runtime"
            with zipfile.ZipFile(dest / ("korean-skills-v" + manifest["version"] + ".zip")) as z:
                z.extractall(runtime)
            target = temp / "installed"
            cmd = [sys.executable, str(runtime / "scripts/install.py")]
            args = ["--dest", str(target), "--pack", "app-launch"]
            for action in ("plan", "apply", "verify"):
                result = subprocess.run(cmd + [action] + args, cwd=runtime, capture_output=True, timeout=30)
                self.assertEqual(result.returncode, 0, result.stderr)
                output = json.loads(result.stdout)
                self.assertEqual(output["conflicts"], 0)
                if action == "plan":
                    self.assertFalse(target.exists())
                if action == "verify":
                    self.assertTrue(output["allIdentical"])
            result = subprocess.run([sys.executable, str(runtime / "scripts/migrate.py"), "--help"],
                                    cwd=runtime, capture_output=True, timeout=20)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertTrue((target / "kr-privacy-audit/SKILL.md").is_file())

    @unittest.skipUnless(shutil.which("node"), "Node is required for extracted MCP checks")
    def test_extracted_client_setup(self):
        with tempfile.TemporaryDirectory() as tmp:
            temp = Path(tmp)
            dist = temp / "dist"
            manifest = bundle.build(ROOT, dist)
            runtime = temp / "runtime"
            aggregate = next(row for row in manifest["archives"] if row["skill"] is None)
            bundle.extract_archive(dist / aggregate["file"], aggregate["sha256"], runtime)
            for args in (["profiles"], ["plan", "--client", "claude-code", "--pack", "seller-operations"], ["check", "--pack", "seller-operations"]):
                proc = subprocess.run(["node", "scripts/ks.mjs", "setup", *args],
                                      cwd=runtime, capture_output=True, timeout=60)
                self.assertEqual(proc.returncode, 0, proc.stderr)
                result = json.loads(proc.stdout)
                if args[0] == "profiles":
                    self.assertEqual(len(result), 8)
                if args[0] == "plan":
                    self.assertFalse(result["clientConfigWritten"])
                if args[0] == "check":
                    self.assertTrue(result["localMcpVerified"])
                    self.assertFalse(result["clientCompatibilityVerified"])

if __name__ == "__main__":
    unittest.main()
