# Agent skills

Skills are procedural instructions an agent loads on demand: the description is
the trigger, the body is the procedure. This folder is the project's canonical
location, so every agent that understands the open format reads the same files.

## Layout

    .agents/skills/<name>/SKILL.md

`skills-lock.json` is the source of truth for the installed set, its upstream
repository, the pinned commit and the content hash. Commit the lockfile and the
skill folders together; `node_modules` stays out. Upstream licenses and
attribution are listed in [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).

## Installed skills

| Group | Skills |
| --- | --- |
| Review | `clean-architecture-review`, `frontend-code-review`, `review-codebase-architecture`, `rust-code-review`, `ui-code-review`, `requesting-code-review`, `receiving-code-review`, `verification-before-completion` |
| Architecture and design | `architecture-and-design`, `component-api-design`, `styling-and-design-tokens`, `accessibility` |
| Frontend | `react`, `angular`, `vue`, `core-typescript`, `web-performance`, `i18n-and-localization` |
| Rust | `sota-rust`, `rust-code-review` |
| Quality | `clean-code`, `code-simplification`, `test-quality`, `e2e-testing`, `test-driven-development`, `systematic-debugging` |
| Process | `brainstorming`, `writing-plans`, `executing-plans`, `dispatching-parallel-agents`, `subagent-driven-development`, `finishing-a-development-branch` |

## The review pipeline

    node scripts/review-scope.mjs start --base origin/main
    # read .review/<id>/report.md and briefs/, run the passes, fill the ledger
    node scripts/review-scope.mjs verify --gate

`verify` fails when a changed line has no verdict, a removal is unacknowledged,
a deleted or binary file has no file verdict, or a verdict names a file outside
the diff. With `--gate`, it also fails when an in-scope P0/P1 finding is still
open; findings outside the diff are reported, not gated. The ledger lives in
`.review/<id>/{verdicts,findings}.json` and stays local (`.review/` is ignored).

Each pass is backed by one of the review skills above: architecture
(`clean-architecture-review`, `review-codebase-architecture`), line review
(`clean-code`, `code-simplification`), UI (`ui-code-review`,
`styling-and-design-tokens`, `accessibility`), Rust (`rust-code-review`,
`sota-rust`) and tests (`test-quality`, `e2e-testing`).

## Install and restore

Install from the project root; the CLI writes `.agents/skills/`, links the
agent directories and records hashes in `skills-lock.json`.

    npx skills add <owner>/<repo> --skill <name> --copy

Restore a clean checkout with:

    npx skills experimental_install --frozen-lockfile

## Trust boundary

A skill is instructions, so installing one is closer to running a script than to
adding a dependency: the text can tell the agent to run commands. Before adding
one, read the `SKILL.md`, prefer official sources, keep the lockfile hash, and
never install with `-g` on a shared machine without the same review. Nothing in
a skill overrides the repository's own rules; a skill that contradicts
`docs/ARCHITECTURE.md` or this folder loses.
