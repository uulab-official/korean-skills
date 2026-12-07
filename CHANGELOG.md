# Changelog

## 0.23.0 — preview
- Added browser tax CSV studio with five local table inputs, templates, editable text, explicit periods and evidence, shared tax validation, Web Crypto review hashes and guarded JSON export. Preserves untouched file text and invalidates stale results. Corrected zero-amount ledger CSV regression to retain the existing helper contract.
- Added offline tax CSV preparation for five canonical Korean/English layouts, strict typed cells and explicit cross-table allocations, full report validation, digest-bound conversion, templates and CLI/bundle regressions. No bank-format guessing, automatic classification, XLSX or CP949 input.
- Added optional cash/ledger reconciliation to tax-prep reports with pseudonymous account balance checks, explicit split allocations, refund signs, internal transfer pairs, unallocated/over-allocated records, evidence scopes and four verified CSV exports. Compatible with VAT review; no bank connection, automated matching, completeness certification or tax-income determination.
- Added optional VAT document review to tax-prep reports: explicit per-line rates and rounding, signed adjustments, user-supplied deduction classifications, recorded tax and one-to-one ledger reconciliation, monthly and evidence checks, and two manifest-verified CSV exports. Unknown classifications block net scenario amounts; no tax-return or deduction determination.
- Added optional HR attendance-to-payroll reconciliation using bounded daily minute allocations, user-provided hourly rates and multipliers, exact per-rule rounding, unique earning targets, separate mismatch/evidence states and two verified CSV exports. Preserved existing payroll totals; no statutory overtime inference or payment execution.
- Added optional HR payroll-period review with bounded earning/deduction records, existing payroll arithmetic, recorded payment reconciliation, distinct missing-input and evidence states, supplied-record totals and two verified CSV exports. Added edge-case, CLI and extracted bundle tests. No statutory rate inference, actual payments or legal payslip certification.
- Added optional seller goal plans for minimum whole-bundle quantities at a fixed SKU mix and exact minimum tick-aligned price for one SKU. Explicit capacity/range bounds, infeasible and missing-input states, existing fee rounding, goal CSV/evidence scopes and brute-force parity tests; no demand forecast or live pricing actions.
- Added opt-in seller scenario unit-economics overrides, exact volume/price/fee/other-cost profit bridge, before/after assumptions and two manifest-verified CSV exports. Missing baselines remain unknown; no demand prediction or changes to fixed costs. Added matrix, MCP, reviewed execution, report and bundle regressions.
- Added opt-in seller portfolio scenarios: explicit dedicated and shared fixed costs, missing-input guards, BigInt totals, target and baseline profit variances and up to ten complete SKU volume alternatives. Shared CLI/MCP/schema/report CSV, evidence scopes and manifest checks, preserving existing requests.
- Added optional local-only pseudonymous references to the NTS adapter and offline review-business-status for normalized snapshot comparison by label, explicit missing/unavailable/new/absent states, opaque field changes and independent snapshot digest checks. Preserved unlabeled lookup output and added mock, CLI and extracted-runtime regressions; no identity or registration verdict.
- Added bounded law-list pagination (up to five pages), sequential fail-fast lookup with count and version checks, and offline review-law-search for normalized single/range snapshots, as-of date classification, law-version grouping and optional digest comparison. Added mock, CLI and extracted-runtime tests. No actual legal applicability or source authentication claims.
- Added offline holiday-business-days CLI: required month planning, strict normalized holiday snapshot checks, record/date reconciliation, custom exclusion union, monthly arithmetic using the existing helper and optional trusted snapshot digest. Added mock adapter integration, edge-case, CLI and extracted bundle regressions; no external retrieval or legal deadline claims.
- Unified three standalone official transports with full request/body timeout, bounded response and JSON tree, safe HTTP/rate-limit diagnostics, fixed endpoints and no automatic retries. Added explicit inclusive 1–12 month holiday-range dry-run and sequential live lookup, fail-fast semantics, stricter NTS input and transport/mock/CLI regressions.
- Added a shared read-only workflow receipt verifier, CLI digest comparisons and local browser results dashboard with status, recorded binding lineage, hash checks and explicit result details. Bounded UTF-8 file/paste import and stale async result isolation; no replay or execution authentication. Added tampering, CLI/browser parity and extracted bundle tests.
- Fixed the static-site canonical redirect probe test after adding the workflow route (four redirects and correct request count). Added a bounded interactive workflow dependency map with typed edges, keyboard selection, cycle prevention, step reordering and profile-specific CLI instructions. Added geometry, scope and browser regressions.
- Added a responsive static workflow editor with scoped recipes, editable stages, dependency and typed-port binding controls, explicit JSON import/export and shared read-only planner diagnostics. Generated browser projection reuses CLI/MCP contracts and planner, never executes helpers, and has parity, desktop/mobile interaction and static site integrity regressions.
- Added explicit same-unit helper result bindings in reviewed CLI workflows (KRW, days, units, date). Scoped contract ports, deferred literal-input diagnostics, runtime full schema validation and result/input hash lineage; no arbitrary paths, coercion or MCP execution. Added golden-port, failure, CLI and extracted-runtime regressions.
- Added CLI-only reviewed workflow execution: complete local plans receive a digest binding inputs, profile and known runtime sources; explicit digest is required to execute. Scope checks, fail-fast execution, bounded per-step results and result digests, no automatic data binding or external calls. Added unit, CLI and extracted-runtime regressions.
- Added read-only workflow planning (44 MCP tools): seven scoped Korean recipes, explicit dependency graphs of up to 20 steps, deterministic topological ordering and per-step input readiness. No automatic data binding or execution. Added CLI, stdio, client self-check, scope, cycle and extracted-runtime regressions.
- Added two scoped MCP discovery tools (43 total) and CLI contract/check-input commands for agent execution contracts and bounded schema-only diagnostics across 34 helpers and three workflows. No execution or input-value echo; added full catalog, fixture, pack, stdio, client self-check and extracted-runtime regressions.
- Integrated opt-in HWPX table-grid review into single/batch previews, normalization, generation and verification (`--check-tables`). Rejects invalid or incomplete reviews before writing, checks actual archive members, allows table-free documents, preserves existing output bytes/manifests and adds policy, tampering, compatibility and CLI regressions.
- Added read-only HWPX table-check for declared direct row/cell geometry, merged spans, overlaps, gaps and invalid addresses; nested tables are independent. Bounded grid work and truncated diagnostic reports, optional strict CLI exit status, and synthetic geometry/privacy/read-only regressions. Existing fill behavior remains unchanged.
- Added explicit HWPX same-style split-token normalization preview and reviewed-digest output, preserving concatenated text, run attributes and unedited paragraphs. Mixed controls/styles and partially repairable templates fail closed; existing fill behavior and ZIP serialization are retained. Added structural, CLI and non-overwrite regressions.
- Added HWPX read-only field-map with section-level inventories, nested table/cell locations, bounded numeric style and cell references, repeated-field counts, explicit location truncation, and regression tests for table structure preservation, unsupported tokens and CLI privacy.
- Added HWPX batch-plan with exact outer ZIP SHA-256 and optional reviewed-output digest gates for single and batch creation. Stale or invalid expected hashes fail before writing; unguarded CLI outputs and embedded manifests remain compatible. Added CLI regression coverage for changed CSV, template, record order, exclusive output and exact hashes.
- Added HWPX header-only UTF-8 CSV template generation and mutually exclusive CSV/JSON batch inputs for preview, creation and rebuild verification, with strict record bounds and no overwrites. Batch verification now rejects unresolved preview-text placeholders even with a rewritten manifest; noncanonical preview paths are rejected for editing. Added parser, CLI and tampering regression coverage.
- Fixed the local CSV/TSV Node test's shadowed `read` variable that failed all six Node matrix jobs; retained browser coverage. Added single HWPX `fill-preview` and `fill-verify` with deterministic preview digest, read-only structural and placeholder checks, optional trusted hash and exact original-input rebuild, plus regression tests and usage guides.
- Added explicit local UTF-8 CSV/TSV file loading into the row editor's text preview, bounded file reads, strict decoding, stale-read cancellation on changes/close, and Node File plus browser interaction regressions. No file upload or automatic storage.
- Added header-only UTF-8 CSV templates and explicit TSV header copying for all seven structured array editors. Removed native paste truncation, display the input size, reject oversize imports atomically, and extend Node and browser regression coverage.
- Fixed the row-editor regression's cross-VM object comparison (prior Node CI failure); added strict bounded TSV/CSV spreadsheet paste with canonical/Korean headers, typed cells, atomic draft append/replace, explicit limits and browser interaction tests. No automatic clipboard reads or storage.
- Added a compact, local transactional row editor for seven structured input arrays across five browser tools, with bounded DOM rows, add/remove, per-cell validation, apply/cancel, null/omission preservation and JSON fallback. Improved workbench spacing and added focused desktop/mobile browser regression definitions.
- Expanded browser tools from 13 to 16 using existing settlement reconciliation, business-day and brokerage helpers. Added settlement review table/filter/CSV, localized labels and lossless nullable integer cap editing. Extended golden fixture and browser regression coverage.
- Fixed a missing closing parenthesis in the PII workflow regression test that caused the previous six Node CI jobs to fail. Added PII access review as a sixth evidence-aware report, with separate policy/case evidence scopes, KST dates, future-scenario markers, summary/cases/mismatch CSV exports and original-input rebuild verification.
- Added `pii-access-review`, a third local review workflow and 41st MCP tool, comparing up to 100 pseudonymous policy scenarios against explicit expected decisions/reasons. Shared schema validation at workflow entry, JSON/Markdown output, scoped-profile isolation, example and extracted-bundle regressions. Previously ignored unknown workflow attributes now fail validation. No production authorization or persisted audit claims.
- Added read-only HWPX batch verification with strict manifest/member checks, bounded nested package inspection, optional trusted archive SHA-256 and optional original-input rebuild comparison. Added tampering, self-consistent manifest rewrite and CLI regression tests. Does not certify authenticity or rendering.
- Added bounded HWPX batch-preview and batch ZIP generation for up to 20 pseudonymous records, deterministic per-document SHA-256 manifest, all-record validation before exclusive output, and conservative pre-substitution expansion limits. Added batch CLI and structural regressions; no Hancom rendering certification.
- Expanded HWPX template editing to inline, multiple and repeated placeholders within a simple paragraph text run, with explicit unsupported-token inventory, affected-paragraph-only layout cache removal, duplicate JSON field rejection and fixed ZIP metadata. Added synthetic structural and CLI regression tests; real Hancom rendering remains unverified.
- Hardened local PII masking and record-scoped policy simulation: short numeric values fall back to full masking unless four digits remain hidden; reject malformed Unicode, explicit null suffixes and unknown policy attributes. Added strict required-field/UTC-year checks and standalone CLI/MCP parity, scope, expiry and deny-precedence regression tests. Conservative preview input/output changes for previously accepted edge cases; not an authorization implementation or a legal masking rule.
- Aligned standalone CSV inspection, report CSV and browser review CSV formula-prefix handling across NFKC-compatible punctuation, whitespace and selected invisible prefixes. Preserve raw parsed cells and numeric amounts; reject NUL, lone surrogates and unknown CSV input fields. Added cross-surface regression tests. Previously generated CSV files with newly detected prefixes may differ on rebuild.
- Refined Korean intent routing: occurrence-level compound suppression, conservative two-character alias matching and repeat-resistant scoring. Added 10 authored retrieval regressions and CLI/MCP/browser parity assertions without changing the response schema.
- Added local result-table search and filtered CSV downloads across all matching pages, with Korean column labels/units, formula-prefix neutralization, and unchanged full JSON. Expanded browser interaction regression definitions.
- Expanded browser tool coverage from 10 to 13 with existing pure annual-leave, severance and income-tax-preparation helpers, localized scalar fields and review indicators.
- Added paginated grant, transaction, classified totals and shared-evidence result tables; full JSON remains available. Missing eligibility continues to suppress severance estimates.
- Added fixture parity and real Chrome regression definitions for the verified production directory, all 13 tool round trips, HR/tax review tables and pagination.

## 0.22.0 — preview
- Shared browser/CLI JSON tree validation, UTF-8 byte limit and fixed parse diagnostics. Browser input and nested field parsing now reject oversized, malformed and reserved-property data before calculation.
- Lossless supported form/JSON transitions, explicit empty arrays, preservation of missing values and field-level focus/error styling. Repeated calculation uses the same shipped computation code.
- Added all ten calculator round-trip browser regressions at 1280, 390 and 320 viewport widths plus byte/structure tests. Cloudflare live deployment remains a separate operational gate.

## 0.21.0 — preview
- Added a distinct production-origin static build, exact CI artifact rebuild check, signed promotion receipt and attempt-specific production artifact.
- Release drafting now requires 12 prerequisite jobs, including the production artifact provenance job; existing ZIP assets remain unchanged in structure.
- Manual Pages direct-upload workflow pins Wrangler action/version, requires exact successful main CI and explicit origin confirmation, checks Pages configuration and unresolved builds without modifying them, and verifies public bytes/headers after upload.
- Added promotion identity, artifact tamper, configuration and read-only preflight regression tests. Credentials, environment approval and live publication require separate operator action; no automatic rollback.

## 0.20.0 — preview
- Added a genuine static 404 page and extensionless Pages canonical URLs, excluding the error page from the sitemap; 90 content pages plus one error page.
- Read-only live verification against trusted rebuild bytes, full expected public asset coverage, MIME and security headers, canonical redirects, 404 and manifest recheck. Bounded requests, concurrency, timeouts and body limits.
- Added synthetic HTTP regression tests and a manual public-origin verification workflow. Actual hosting and external browser interaction must be verified independently.

## 0.19.0 — preview
- Added strict static artifact verification with bounded paths, file set, hashes and trusted-source byte-identical rebuild comparison.
- CI verifies both the preview output and an explicit synthetic HTTPS production build before packaging. Added tamper, rewritten manifest, missing/extra and invalid path regressions. Live hosting is not implied.

## 0.18.0 — preview
- Added seven startup-selected MCP pack profiles, filtering direct helper execution and all discovery responses. Full 40-tool behavior remains the default; composite workflow calls are disabled in scoped profiles.
- Added local absolute-path configuration generation for Codex, Claude Code, Cursor and generic stdio clients, plus bounded four-version local MCP subprocess checks.
- Added profile isolation, real subprocess, configuration, relocated path and extracted-runtime regressions. No client settings writes or real AI client/model certification.

## 0.17.0 — preview
- Added explicit version-specific prerelease draft requests and exact-run/attempt/commit required-job validation, reproducible CI artifact comparison, release-evidence manifest, and standalone verifier asset.
- CI release gate produces GitHub signed build provenance, verifies expected repository/workflow/ref/source commit, creates a draft only, and compares downloaded draft assets. No automatic public or stable publication.
- Pinned official CI actions to inspected full commit SHAs and added release candidate regression tests. External signing/upload results require confirmation from actual workflow execution.

## 0.16.0 — preview
- Standardized generated CLI boundaries across all 34 standalone helpers and three official adapters. Bounded pre-parse byte reads, strict UTF-8, bounded JSON structure, reserved-key/nonfinite-number rejection, fixed non-echoing errors and output size checks.
- Shared bounded report/workflow/evaluation input and MCP tree validation; strict UTF-8 decoding of NTS JSON responses. Existing standalone package layout and calculation fixtures are retained.
- Added synchronization gate and actual process regressions for each standalone entry, malformed inputs, byte boundaries, Korean multibyte input, and oversized input before EOF.
- Intentional preview compatibility change: some former character-based limits are now stricter UTF-8 byte limits. No runtime sandbox or live-client/domain certification is claimed.

## 0.15.0 — preview
- Added single-archive SHA-256 inspection and exclusive extraction from a validated bounded snapshot; works with only the trusted bundle verifier script.
- Shared strict ZIP validation for release verification and extraction: regular UTF-8 files, path/size/count limits, Windows reserved names, case-insensitive directory and file conflicts, required catalog/pack/skill layout and license equality.
- Bounded release verification and per-file SHA-256 parity across standalone and aggregate archives; malformed archives and wrong hashes rejected before extraction.
- Cross-platform malicious-archive, actual bundle, isolated verifier and existing directory tests. No signature, runtime sandbox or source-authentication claims.

## 0.14.0 — preview
- Portable aggregate ZIP includes offline installation and migration tools; supports explicit full-library selection and matching per-skill license copies.
- Non-destructive migration plan compares previous source, installed skills and current source; reports additions, removals, modifications, conflicts and omitted entries. Plan-hash-bound staging copies only selected skills into a new directory and verifies them.
- Added conflict, stale-plan, version, selection, destination, license and extracted-installer tests. No in-place update, automatic merging or activation, source authentication or real client compatibility claims.

## 0.13.0 — preview
- Expanded report packages from three to five: multi-employee HR review and year-scoped tax preparation with monthly and transaction-level CSV, evidence coverage, explicit missing inputs, and conditional severance estimates.
- Added exact-input rebuild verification for every report type, requiring a matching runtime version and comparing all output bytes (including the manifest). Integrity and input authenticity remain distinct.
- Bounded UTF-8 input for report/workflow CLI and new report, tamper, cutoff, and extracted-bundle regression tests.
- No automated filing, wage payment, statutory or tax determination, evidence authentication, or external data retrieval added.

## 0.12.0 — preview
- Converted three existing Korean HR/tax skills into executable offline helpers: minute-based leave ledger, user-confirmed gross severance scenario, and year-scoped income/expense evidence preparation.
- 74 skills, 34 helpers, 40 MCP tools; strict bounded JSON input, exact integer/rational arithmetic, explicit review boundaries and 34 linked evaluation fixtures.
- New golden, malformed-input, overflow, ledger consistency, CLI/MCP and full-install/package regression cases. No actual tax, statutory entitlement, filing or payment determination claimed.

## 0.11.0 — preview
- Curated 414 Korean task aliases across 74 skills; extended ranked keyword/initial search and conservative task-phrase routing with explicit ambiguous/no-match states and public matched phrases.
- Added CLI route, read-only kr_route_task MCP discovery (37 tools total), and a static directory task finder sharing the same routing logic.
- Authored 37 retrieval regression examples plus exact identifiers/titles, schema, cross-surface and actual Chrome interaction tests. These are lexical tests, not independent model benchmarks.
- No automatic skill execution, credential use, official applicability inference or raw query echo in routing results.

## 0.10.0 — preview
- Fixed CLI entry detection through symlinked parent paths (including macOS temporary directories) across standalone helpers and adapters; added regression coverage.
- Replaced generic evaluation prompts with 296 task-specific cases and 666 reviewer criteria, 222 critical boundaries, 31 linked helper fixtures.
- Offline prompt/rubric separation, suite-hash-bound observation templates, explicit evidence references, incomplete/failed/partial assessment checks and full-suite reported-pass gate.
- Complete-library temporary-folder installation and standalone helper valid/invalid execution, official-adapter dry-run and command-help checks across the existing OS matrix.
- Evaluation kit artifact and aggregate ZIP support. No model evaluations, independent evidence verification or client certification claimed.

## 0.9.0 — preview
- Dependency-free static site generator for individual skill guides, domain pages and work packs, plus ranked Korean catalog search and calculator deep links.
- Safe guide rendering, copyable commands, responsive light/dark layout, explicit preview-indexing controls, canonical/OG and sitemap generation with an approved HTTPS base.
- Deterministic output manifest, static links and SEO checks, Chrome desktop/mobile viewport interaction tests, generated deployment CI artifact.
- No actual hosting, domain or search-engine indexing claimed.

## 0.8.0 — preview
- Evidence-aware seller, launch, and calendar review packages: source register, scope bindings, review dates and inclusive applicability coverage; all reports require independent review.
- Deterministic JSON/Markdown/printable HTML/CSV export, evidence-filtered calendar ICS, SHA-256 manifest, exclusive output and tamper checks.
- Report preview and export CLI, fixed output file allowlist, CSV formula-prefix mitigation, escaped HTML, source-code content omitted from reports, aggregate ZIP runtime support and regression tests.
- No new live data sources, automated approvals, authenticated evidence, or MCP file-write capabilities claimed.

## 0.7.0 — preview
- 74 skills, 31 offline Node.js helpers, 36 MCP tools, three official read-only API adapters.
- MOLEG promulgation-based law-name search with page checks, KASI monthly holiday lookup with response coverage checks and deduplication. Explicit dry-run/live, fixed HTTPS hosts, credential-safe errors, bounded JSON responses.
- Business-day calculation with supplied exclusions and tax-calendar date-only ICS generation with confirmed-only export, escaping and UTF-8 folding.
- Unified connector CLI discovery and invocation; schema, mocked network, standalone and generated-catalog consistency checks.
- Manual preview release draft workflow verifies successful exact-commit CI and byte-identical rebuilt assets before creating a draft. No actual API-key calls or release publication claimed.

## 0.6.0 — preview
- Offline tool lab with ten browser calculators, form/JSON editing, synthetic examples, result cards, local result copying and seven work packs.
- Generated browser engine reuses existing CLI calculations and MCP schemas; golden-fixture equivalence and strict input validation tests.
- Responsive layout, dark mode, keyboard focus, stale-result invalidation, and a connection-blocking CSP.
- Actual Chrome desktop/mobile-viewport smoke-test definition and static-site CI artifact; website files included in aggregate ZIP. No live hosting or actual model-client validation claimed.

## 0.5.0 — preview
- Local, dependency-free stdio MCP with 34 read-only tools, explicit JSON schemas, bounded framing and sanitized errors.
- Modern 2026-07-28 request metadata and legacy 2025-11-25 / 2025-06-18 / 2025-03-26 initialization paths.
- All helper fixtures exercised through the actual MCP subprocess; protocol errors, discovery and workflow tests.
- Aggregate ZIP now includes CLI and MCP runtime, with extracted-process tests. Individual skill ZIPs remain independent.
- Actual client interoperability, live API credentials, HWPX rendering and domain expert review are not claimed.

## 0.4.0 — preview
- Seven curated, deduplicated skill packs; offline explicit-destination installation planning, conflict detection, exclusive writes, and installed-file verification.
- Ranked Korean initial-consonant and multi-term CLI search, pack discovery.
- Two composite workflows: SKU margin, inventory and settlement review; launch checklist and privacy evidence review. JSON and Markdown outputs, with explicit missing data and no approval claims.
- Pack metadata included in aggregate bundles; installer regression tests in three OS jobs. Client recognition and live legal/API validation remain outstanding.

## Unreleased — v0.3 distribution hardening
- Read-only project scanner, bounded file selection and Markdown evidence reports for 10 launch areas; no automatic approvals.
- Reproducible skill-level and aggregate ZIP packaging with SHA-256 manifests, archive consistency validation and standalone extraction tests.
- CI bundle artifact job gated by Node and HWPX tests. Actual client installations, live API calls and Hancom rendering remain unverified.

## 0.3.0 — preview
- 71 skills, 29 offline Node.js helpers and two additional manually invoked adapters.
- Record-scoped PII policy simulation, privacy-policy draft, printable Korean official-letter draft, supplied-clause diff.
- Official NTS business-status API adapter with explicit live mode, BYOK, response limits and mocked network tests.
- Python HWPX basic package inspection and single-run template filling; no overwrite, bounded ZIP/XML processing and synthetic package tests.
- Added Python HWPX tests to Linux/macOS/Windows CI. No live API credential, full OWPML schema or Hancom rendering verification claimed.

## 0.2.0 — preview
- Expanded from 64 to 70 skills and from 13 to 25 offline tools.
- Added privacy lexical audit, launch/commerce evidence checklists, consent replay, product disclosure evidence and evidence timeline.
- Added KST deadline comparison, business-number format-only validation, UTF-8 CSV parsing, KRW display, settlement reconciliation and source applicability-date comparison.
- Added dependency-free list/search/info/example/run/install-command/doctor CLI.
- Generated static catalog with search, category filters, helper filter, mobile layout and copy commands.
- Added release consistency validation, CLI regression tests, deterministic tool fixtures and six-job CI matrix.
- Added evaluation specifications for all skills. No agent behavior benchmark or domain expert approval is claimed.

## 0.1.0 — preview
- Initial 64 workflow skills, 13 local tools, catalog, documentation and CI.
