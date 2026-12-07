# Korean Skills

**Open-source Agent Skills for Korea, by UULAB.** v0.23.0 preview: 74 workflows, 34 offline Node.js helpers, three official API adapters and one HWPX adapter, seven domains.

[한국어](README.md) · [Catalog](docs/catalog.md) · [CLI](docs/cli.md) · [Local tools](docs/local-tools.md)

Install a skill with a compatible Agent Skills client (review permissions and contents first):

```sh
npx skills add uulab-official/korean-skills --skill kr-service-launch
```

Clone the repository and use Node.js 22+ without installing dependencies:

```sh
git clone https://github.com/uulab-official/korean-skills.git
cd korean-skills
node scripts/ks.mjs list --helpers
node scripts/ks.mjs example kr-korean-currency
node scripts/ks.mjs run kr-korean-currency < skills/kr-korean-currency/assets/example.json
npm test
```

Tools run locally using supplied inputs, not automatically retrieved facts. Privacy-audit outputs are lexical hints, not security or compliance certification. Legal, tax and employment outputs require current official-source and professional review. The official NTS status adapter is mock-tested only; live credentials, HWPX rendering, and agent compatibility require separate verification. See [connector and HWPX guide](docs/connectors.md). Evaluation cases are specifications, not executed model benchmarks. No mandatory backend or telemetry.

- [Usage](docs/usage.md)
- [Changelog](CHANGELOG.md)
- [Sources](docs/sources.md)
- [Roadmap](ROADMAP.md)
- [Contributing](CONTRIBUTING.md)
- [Security](SECURITY.md)

Apache-2.0.

## Project evidence and standalone bundles

Run `node scripts/ks.mjs audit-project /path/to/authorized/project --markdown` for bounded read-only lexical evidence (not a compliance verdict). Run `python scripts/bundle.py build --out dist` and `python scripts/bundle.py verify --out dist` to create and verify deterministic standalone skill archives and an aggregate ZIP. See [distribution guide](docs/distribution.md).

## v0.4 packs and workflows

Seven task-specific packs; offline, explicit-destination installer with plan/apply/verify, no overwrites; ranked Korean multi-term and initial-consonant search. `node scripts/ks.mjs packs` lists packs. `node scripts/ks.mjs workflow seller-review < examples/workflows/seller-review.json` and `node scripts/ks.mjs workflow launch-review < examples/workflows/launch-review.json` combine existing helpers into review reports without external calls. See [installation](docs/install.md) and [workflows](docs/workflows.md). Client recognition is not established by folder-copy verification.

## Local MCP (v0.5)

44 tools: 34 offline helpers, three review workflows and seven discovery/input-check/planning tools. No remote endpoint, live API, arbitrary file access or write tools are exposed. Register `node /absolute/path/korean-skills/scripts/mcp.mjs` in a compatible stdio client. See [MCP guide](docs/mcp.md) for protocol versions and limits. The aggregate archive also includes the required CLI/MCP runtime. Actual client recognition and model usage require separate verification.

## Browser tool lab (v0.6)

Open `apps/website/tools.html` in a browser for 16 offline calculation and review tools, form/JSON inputs, example values, result summaries, and seven work packs. The generated browser engine reuses existing CLI calculation code and MCP schemas; inputs are not sent over the network by the page. No hosted deployment is claimed. See [web tools](docs/web-tools.md).

## Official data and calendar tools (v0.7)

Three explicit-mode official lookup adapters: NTS business status, MOLEG promulgation-based law search, KASI public holidays. Bring your own approved credentials. Live calls are not exposed via MCP, and authenticated live tests remain outstanding. Business-day counting and tax-calendar ICS generation consume user-confirmed dates; no automatic legal deadline decision or calendar write.

## Evidence-aware reports (v0.8)

Generate seller, launch, and calendar review packages with JSON, Markdown, printable HTML, CSV, optional calendar ICS and a SHA-256 manifest. User-supplied source references and date coverage are tracked separately from actual external verification. `node scripts/ks.mjs report seller-review --out ../seller-report < examples/reports/seller-review.json` exports to an explicitly selected new directory outside the checkout; `verify-report` checks integrity, not authenticity. See [report guide](docs/reports.md).

## Static public directory (v0.9)

Build with `npm run build:site` and open `site-dist/index.html`. Every skill, category and work pack has an independent guide page, Korean ranked search and calculator deep links. Preview indexing is disabled by default; pass an approved HTTPS `--base-url` when generating a production deployment artifact. See [deployment guide](docs/deployment.md). No live hosting or search-engine indexing is claimed.

## Evaluation and full-install validation (v0.10)

296 task-specific scenarios and 666 reviewer criteria for 74 skills, with 31 linked deterministic helper fixtures. Use `node scripts/evaluate.mjs summary`, `packet`, `rubric`, `template` and `assess` to prepare and record reviewer observations. Full-library temporary-folder installation tests validate every skill and helper. No external model execution or independent certification is claimed. [Evaluation guide](docs/evaluation.md).

## Korean task finder (v0.11)

414 curated aliases for 74 skills; explainable candidate suggestions with ambiguous/no-match states, shared across the CLI, `kr_route_task` MCP discovery tool and generated directory. No model calls, execution or applicability claims. See [routing guide](docs/routing.md).

## HR and tax-preparation tools (v0.12)

Three existing skills now include local execution: explicit leave-grant ledger replay, a gross severance scenario using user-confirmed wage and service data, and year-scoped income/expense preparation with evidence-review flags. No statutory entitlement, deductibility, tax liability, payment or filing is determined. [Input guide](docs/hr-tax-tools.md).

## HR and tax review packages (v0.13)

Five local report types now include multi-employee leave/severance review and year-scoped tax preparation with monthly records and source coverage. `verify-report-input` rebuilds every artifact from separately supplied input and compares bytes for the matching runtime version. No legal payment, statutory entitlement, tax liability, filing or input authenticity is established. [Report guide](docs/hr-tax-reports.md).

## Portable install and version staging (v0.14)

The aggregate ZIP includes the offline installer and migration planner. Compare a trusted previous release with the installed files and stage the reviewed selection in a new directory using the plan hash. No in-place changes, merging, activation, or credential use. See [migration guide](docs/migration.md).

## Verified archive inspection and extraction (v0.15)

Inspect a single skill or aggregate archive with an explicitly provided trusted SHA-256, validate its bounded regular UTF-8 entries, catalog and expected layout, and extract only to a new directory. No network, automatic execution, overwrites, or publisher authentication. See [archive guide](docs/unpacking.md).

## Runtime boundaries (v0.16)

All 34 standalone helpers and three official adapters use a synchronized bounded JSON CLI entry, strict UTF-8 decoding, bounded trees, reserved-key rejection, fixed non-echoing diagnostics and bounded emitted JSON. Root report/workflow/evaluation input and MCP tree checks share a boundary module. Run `npm run test:runtime` and `npm test`. [Runtime safety](docs/runtime-safety.md). The tighter byte limits are intentional preview compatibility changes; this is not a runtime sandbox.

## Attested release candidates (v0.17)

An explicit version-specific draft request gates exact-CI evidence, byte-identical rebuilds, signed GitHub build provenance, and a downloaded-draft asset comparison. The workflow prepares a prerelease draft only; a maintainer reviews and publishes it. CI Actions use pinned full commit SHAs. [Release verification](docs/release.md).

## Scoped MCP setup (v0.18)

Generate reviewed local client configuration snippets for Codex, Claude Code, Cursor or generic stdio clients. Seven optional startup-selected pack profiles restrict direct tools and discovery; composite MCP workflows remain full-profile only. `setup check` runs actual local subprocess protocol probes. No client configuration is modified and external client/model compatibility is not certified. [Setup guide](docs/client-setup.md).

## Static deployment verification (v0.19)

Verify a static output's exact file set, bounded paths, sizes, SHA-256 and byte-identical rebuild from trusted source. CI checks preview and synthetic production base configurations. This does not confirm live hosting. See [deployment guide](docs/deployment.md).

## Live deployment verification (v0.20)

Cloudflare Pages canonical URL mapping and a custom 404 page avoid SPA fallback and stale SEO targets. Verify every expected public asset against a trusted source rebuild, check response MIME/security headers, exact canonical redirects, a real 404, and recheck the manifest after the probe. Local mocked HTTP regression tests are not live verification. The read-only manual workflow targets the configured Pages production origin. [Deployment guide](docs/deployment.md).

## Attested production promotion (v0.21)

Build and verify the exact Pages production origin in CI. After required validation, an independent job checks the downloaded site's bytes against trusted source and attests a receipt binding the manifest and exact CI run/attempt/commit. The manual promotion workflow verifies provenance and the existing Pages configuration, rejects unresolved deployments, uploads only the verified site subtree, and checks actual HTTP responses. It requires separately configured Pages credentials and explicit operator confirmation. No production deployment or live availability is inferred from CI alone. [Deployment guide](docs/deployment.md).

## Browser input fidelity (v0.22)

All ten calculators enforce the shared JSON tree limits and 1,000,000 UTF-8 byte input cap. Form/JSON switching preserves missing fields and explicit empty arrays; unsupported supplied values are not silently dropped. Field-level errors and all-calculator browser round-trip regressions cover desktop and two mobile widths. Actual production hosting is separately verified.

## Browser HR and tax review (v0.23)

Thirteen offline browser tools now include supplied annual-leave ledger replay, eligible-scenario severance estimates, and tax-record classification using the exact shipped CLI/MCP calculation code. Paginated review tables expose grant balances, recorded income/expenses and evidence review indicators; full JSON remains available. CI additionally runs Chrome against the verified production-site directory before artifact upload. No legal, payment, tax filing or live hosting certification is implied.

Korean task routing preserves independent occurrences of overlapping intents, rejects incidental prefixes of short Korean aliases, and does not reward repeated identical phrases. These are deterministic lexical rules, not model intent recognition. See [routing guide](docs/routing.md).

The PII access review workflow compares up to 100 synthetic access scenarios against a supplied policy and expected decisions/reasons. It reports unexpected allows, denies and reason mismatches, without reading records or enforcing authorization. All workflow entry points now use the same explicit input schema. [Workflow guide](docs/workflows.md).

The local data editor supports seven simple object arrays across quotation, VAT, HR, tax and settlement. Add, remove and edit up to 100 rows with transactional apply/cancel, schema validation, and explicit null/omission handling. Larger inputs retain the existing JSON path. No automatic storage or external calls.

The offline row editor offers schema-specific, header-only CSV templates and explicit TSV header copying for seven input arrays. Oversized pasted data is rejected atomically rather than silently truncated. No user-entered data is included in templates.

The local editor can load explicitly selected UTF-8 CSV/TSV files into its text preview, with byte and decoded-length limits, strict decoding and stale-read isolation. Existing draft import and apply/cancel gates remain unchanged. XLSX, CP949 and UTF-16 files are not supported directly.

Single HWPX documents now support `fill-preview` (no output file, exact generated digest) and read-only `fill-verify`, including optional trusted SHA-256 and byte-for-byte rebuild from original inputs. This does not certify authenticity or Hancom rendering.

HWPX batch automation supports header-only UTF-8 CSV generation (`batch-template`) and explicit `--records-csv` input for preview, creation and rebuild verification. CSV uses the existing record validation and deterministic output; XLSX and CP949 are not supported directly.

HWPX `batch-plan` computes the exact final ZIP digest without writing. Optional `--expect-sha256` on single and batch creation rejects changed output before any write, preserving existing commands and archive manifest format. It is not a signature or proof of human approval.

HWPX `field-map` provides read-only paragraph/run and nested table/cell locations for supported placeholders, including bounded declared cell coordinates and style references. It omits arbitrary document text, caps location entries, and does not validate grid geometry or rendering.

HWPX `normalize-preview` and reviewed-digest `normalize-template` can repair split tokens across adjacent plain runs with identical explicit character styles and attributes. Existing fill stays strict; mixed controls/styles, unresolved tokens and overwrites are rejected. Rendering remains unverified.

HWPX `table-check` reviews declared table dimensions, cell coordinates, merged spans, overlaps and gaps, with independent nested tables, bounded grid work and optional strict exit status. It does not modify documents or certify OWPML validity or rendering.

Optional `--check-tables` gates HWPX previews, normalization, creation and verification on bounded declared grid review of each actual document. Invalid or incomplete reviews fail before writing; table-free documents remain allowed. Unguarded behavior and embedded manifests are unchanged.

Read-only skill contracts and input checks are available via CLI and MCP for all 74 skills and three composite workflows. Supported helper/workflow schemas are checked without execution; unknown keys and input values are never echoed. See [skill contracts](docs/skill-contracts.md).

The read-only workflow planner provides seven curated Korean task recipes and explicit dependency graphs of up to 20 steps, with scoped capability and input-schema checks. No execution, automatic data binding, or dependency-completion claims. [Planner guide](docs/workflow-planner.md).

Reviewed local workflow execution is available through CLI-only `review-workflow` and `run-workflow --expect-sha256`. It binds the reviewed inputs, profile and known runtime source digest, invokes only registered local helpers/workflows, and stops subsequent steps after failure. No automatic data binding, external calls or MCP executor. [Execution guide](docs/reviewed-workflow.md).

Explicit same-unit scalar bindings connect declared helper result ports to reviewed local CLI inputs, with deferred preflight, runtime schema checks and input/result hash lineage. No arbitrary expressions, nested paths, coercion, or MCP executor. See the bound quotation example and [execution guide](docs/reviewed-workflow.md).

The built static site includes a responsive workflow editor at `workflow.html`: scoped recipes, explicit steps, typed bindings, input JSON, shared planner diagnostics and manual plan export. It never runs helpers or persists input; execution remains in the reviewed local CLI.

The workflow studio now visualizes actual dependency waves and typed edges, supports keyboard node selection and step reordering, prevents cyclic dependency selection, and prints scope-specific CLI commands. The map is structural preview, not execution status.

Inspect local run receipts in the workflow studio or with `verify-workflow-result`. Shared checks cover result hashes, recorded binding lineage, scope, dependency order and status totals. Optional trusted digest comparison is not execution authentication or replay. No upload or persistent storage.

All three official adapters use synchronized bounded transport, safe rate-limit/access/timeout diagnostics and no automatic retries. The holiday adapter accepts explicit inclusive month ranges (up to 12 months), with dry-run scope and sequential approved live requests. Authenticated live API compatibility remains unverified.

Offline `holiday-business-days` bridges supplied normalized holiday lookup snapshots into the existing business-day helper. It plans the required month range, checks recorded month coverage and holiday aggregation, deduplicates custom exclusions, returns monthly arithmetic and optionally compares a trusted snapshot digest. Synthetic examples are not official calendars; authenticity and legal deadlines remain unverified. [Guide](docs/holiday-business-days.md).

Law search now supports explicitly bounded ranges of up to five pages, with count and duplicate-version checks. Offline `review-law-search` validates supplied normalized metadata, groups law versions and classifies recorded dates relative to an as-of date without determining current law or legal applicability. [Guide](docs/law-search-review.md).

The NTS status adapter accepts optional caller-assigned pseudonymous references that stay local. Offline `review-business-status` compares normalized labeled snapshots across reordered lists, distinguishes missing and unavailable responses from recorded metadata changes, and optionally compares independent digests. No identity or transaction-suitability verdict. [Guide](docs/business-status-review.md).

Optional seller-review portfolio mode aggregates explicit per-product and shared period costs, checks missing baseline inputs, compares up to ten complete volume scenarios and target-profit variances, and adds a verified portfolio CSV report. Existing inputs remain compatible; no realized profit or fee/tax verification. [Guide](docs/workflows.md).

Seller portfolio scenarios now support explicit unit price, non-fee costs, fee rates and fee rounding overrides with fixed costs unchanged. A reconciled volume/price/fee/other-cost bridge and two optional CSV reports show arithmetic attribution, not causality or realized profit.

Optional seller goal plans solve minimum whole bundles for a supplied product mix or the minimum tick-aligned price for one SKU, under explicit bounds and fixed period costs. Includes infeasible/missing-input states, goal CSV and evidence scopes. Not demand forecasting or unconstrained optimization.

Optional HR payroll review adds bounded pay-period line items, recorded-payment reconciliation, missing-input states, separate evidence scopes, supplied-record totals and two verified CSV exports. Existing leave/severance reports are retained; no statutory rates, payment execution or legal payslip certification.

Optional attendance review links user-classified, mutually exclusive daily minutes to explicit hourly-rate rules and recorded earning lines, with exact rounding, mismatch and evidence checks, and two manifest-verified CSV exports. No statutory work-time classification, wage entitlement or payment execution.

Optional VAT document review links explicit rates, signed adjustments, user-supplied purchase classifications, recorded tax and ledger evidence to monthly review and two verified CSV exports. Unreviewed purchase classifications prevent a net scenario amount; no verified tax liability, refund, deduction or filing.

Optional cash ledger review adds pseudonymous statement records, explicit split allocations, transfer-pair and balance arithmetic, separate evidence checks and four verified CSV exports alongside VAT review. No bank connection, automated matching, payment or tax-income determination.

Offline tax CSV import supports five canonical Korean/English table layouts, strict typed parsing, full report validation and digest-bound conversion to a report envelope. No automatic bank export mapping, XLSX/CP949 import, or tax classification. [Guide](docs/tax-csv-import.md).

The static workflow page now includes a local tax CSV studio with canonical templates, UTF-8 file selection and editing, review summaries and export of report input JSON. Shared validation and Web Crypto digests are tested against CLI output. No upload or persistent storage.
