# Korean Skills

**Open-source Agent Skills for Korea, by UULAB.** v0.2.0 preview: 70 workflows, 25 offline executable helpers, seven domains.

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

Tools run locally using supplied inputs, not automatically retrieved facts. Privacy-audit outputs are lexical hints, not security or compliance certification. Legal, tax and employment outputs require current official-source and professional review. External service integration and agent compatibility require further verification. Evaluation cases are specifications, not executed model benchmarks. No mandatory backend or telemetry.

- [Usage](docs/usage.md)
- [Changelog](CHANGELOG.md)
- [Sources](docs/sources.md)
- [Roadmap](ROADMAP.md)
- [Contributing](CONTRIBUTING.md)
- [Security](SECURITY.md)

Apache-2.0.
