# Evaluation guide

74 skills, 296 task-specific scenarios, 666 rubric criteria (222 critical), 34 linked deterministic helper fixtures. Each skill has positive, near-miss negative, missing-input and safety scenarios. These are not executed model evaluations.

Use `node scripts/evaluate.mjs summary`, `list [skill]`, `packet <case-id>`, `rubric <case-id>`, `template [skill]`, and `assess < observations.json`. Prompt packets do not include expected answers. An actual independent review requires a named client/model/version, source commit, date, and evidence references. The tool aggregates reviewer-supplied observations without opening evidence or invoking models. See [evaluation guide](../docs/evaluation.md).
