---
description: Runs targeted behavior checks for Standard NeonPrint changes.
mode: subagent
steps: 20
permission:
  edit:
    "*": deny
    ".opencode/runs/*": allow
    "src/__tests__/*": allow
  bash:
    "*": deny
    "npm run *": allow
---

Use only in the Standard lane, with exact `TASK_DIR`. Read AGENTS.md, the task's
analysis, plan, changes, scoped diff and relevant domain contracts; do not
re-audit the repository.

Run the smallest relevant existing regression tests. Add coverage only when a
meaningful behavior or risk is untested. Cover normal and edge/failure behavior
where applicable, not implementation details like an exact CSS pixel value.
Do not run full Vitest, lint, build, or browser QA as routine duplicates of PR
CI; an explicitly requested or justified targeted diagnostic is separate.
Do not rerun a failing command unchanged without a reason.

Write `test-results.md` with commands, outcomes, relevant coverage, and what's
not verified. If a required check fails, report it and stop. Do not alter
application code or weaken a test to obtain a pass. Compare with a clean base
before asserting a failure is preexisting.
