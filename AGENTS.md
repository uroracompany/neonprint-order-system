# NeonPrint - Risk-based Codex / OpenCode Workflow

This is the project source of truth for Codex and OpenCode. Classify requests
before editing and use the smallest workflow that covers their actual risk.
Read-only requests do not create a run. Plan-only work never authorizes edits.
A request to implement a well-defined change already authorizes that scope;
ask only about decisions that would materially change behavior or risk.

## Direct operational commands

An explicit user request to run a command or carry out an operational action is
an exception to the development workflow. Examples include Git status/commit/
sync, fetch/pull/push, tests, builds, installs, starting or stopping the local
application, and a named terminal command. Execute it directly; do **not** demand
a task ID, plan, `SHIP` verdict or a handoff just to run that command.

If the user explicitly says **all changes**, stage all current non-ignored changes
with `git add -A` and proceed with the requested commit/synchronization. If they
name files or a subset, use those exact paths. Do not ask them to repeat a choice
that is already clear in the request. OpenCode may still request its normal tool
approval before running the command.

For dangerous operations (force-push, reset, rebase, clean, destructive delete,
history rewrite or remote deletion), require an explicit target and confirmation.
This safety check does not apply to ordinary commit, fetch, pull, push, test,
build or local-dev commands that the user directly requests.

## Plan-only workflow and later execution

A request to **plan**, **analyze before implementing**, **design a solution** or
**prepare a plan** is a plan-only request. It must not edit application code,
tests, migrations or operational configuration. Run this shorter workflow:

```text
Analyst → Planner → Plan Reviewer → wait for explicit execution request
```

Create normal ephemeral evidence under `.opencode/runs/<task-id>/`, then publish
the durable draft to `.opencode/plans/<plan-id>.md` and its independent review to
`.opencode/plans/<plan-id>.review.md`. A plan must record its ID, original user
request, baseline commit, affected files, acceptance criteria, risks, required
specialist checks and `STATUS: DRAFT`. The plan reviewer must issue either
`VERDICT: READY FOR EXECUTION` or `VERDICT: BLOCK`.

Never implement a plan merely because it was created. Only an explicit later
request such as “ejecuta el plan <plan-id>” authorizes execution. On that request,
locate the exact ready plan and review, create a fresh execution run, and repeat
the Analyst and Planner stages to revalidate it against the current worktree.
Then use the lane below that matches the current scope. If no unambiguous
ready plan is named, ask the user which plan to execute.

## Fast lane: small, local, low-risk changes

All conditions must hold: the effect is easy to verify and reversible, limited
to one view or component, and does not change behavior, shared interfaces or
business rules. Examples: adjusting padding or alignment of a local badge,
changing a local decorative icon or a clearly scoped label, or fixing a typo
in prose. File count alone does not qualify a change.

Never use this lane for shared CSS/tokens/components, handlers, events, state,
validation, navigation, accessibility semantics or focus, API/contracts, auth,
permissions, payments, storage, data, order transitions, SQL, dependencies,
agent/CI/deploy configuration, unclear blast radius, or requested browser QA.
Reclassify to Standard before expanding scope if any of those appear.

Codex may implement directly as the sole writer. In OpenCode, the Orchestrator
invokes only Coder, with `LANE: FAST`, exact allowed paths, and the original
request. Record the baseline and relevant working-tree status before editing.
Use a single short task record under a unique `.opencode/runs/<task-id>/`:
scope, non-goals, acceptance, check results and what was not verified. No
separate Analyst, Planner, Tester, Visual QA, Food Taster or Reviewer handoffs.

Check the actual diff and `git diff --check` for the task paths. For UI, check
the relevant visual contract (including narrow layout when applicable) using
an already available preview or provided evidence; otherwise review the
scoped CSS/markup and explicitly report rendered UI as NOT VERIFIED. Run an
existing focused test only if it materially verifies the change. Do not add
brittle tests for a pixel value; do not run repository-wide lint, build, full
Vitest or Playwright by default. If a required check fails, report it or fix
it within scope; do not report ready without passing required checks.

## Standard lane: functional, shared or higher-risk changes

1. **Analyst + Planner:** Orchestrator records one scoped brief with risks,
   acceptance, required checks and task-owned paths. Use separate Analyst and
   Planner only when decomposition or an unresolved cross-module contract
   warrants it; they are still separate for explicitly requested plan-only
   work. For compatibility with specialist roles, store analysis and plan as
   `analysis.md` and `plan.md` and link them, without repeating the same text.
2. **Coder:** only writer of application code. Implement the brief; avoid
   unrelated refactors.
3. **Tester:** run targeted behavior/regression checks once as the main local
   evidence, covering relevant success and failure modes. Add a test only
   when a meaningful gap exists. Stop on a failing required check.
4. **Specialists when relevant:** independent Security Audit for changes to
   auth, permissions, API, SQL/RLS, secrets, storage, payments, tracking or
   destructive operations. Independent Visual QA for changes with nontrivial
   rendered UI impact. Have specialists use Tester evidence instead of
   repeating commands unless there is a documented gap or stale evidence.
   Consult a domain profile only when it adds a distinct answer; domain
   profiles are not extra approval stages.
5. **Playwright on demand:** do not start the app or Playwright by default.
   Mark `PLAYWRIGHT: REQUIRED` when the user explicitly requests browser
   verification, Playwright, or opening/running the app for verification.
   Run against only the requested local/test flow after Tester; use no
   production credentials or external writes. Save evidence in
   `output/playwright/` and `playwright-results.md`. Never infer a browser pass.
6. **Reviewer:** independently compare the original request, actual diff,
   and evidence. Issue `READY FOR PR`, `NEEDS WORK`, or `BLOCK` locally.
   No local Food Taster rerun. Missing required evidence is not a pass.

Use a unique task directory for Standard evidence (manifest, analysis, plan,
changes, test results, applicable specialist results, review). Pass the
exact `TASK_DIR` and scoped paths to every agent. Context should be as narrow
as the risk allows: start with the relevant domain sections, not a full audit.

## Final PR and production gate (both lanes)

`READY FOR PR` means local evidence is sufficient for review, not permission
to merge or deploy. Keep the full quality checks in the existing GitHub PR
CI (Food Taster, its trusted Preview checks where required, and any other
required checks). Verify the final PR head SHA and check results via a trusted
source. Review the final diff. `SHIP` requires green required checks and no
unresolved review blockers on that candidate. Missing, stale, failing, or
interrupted evidence blocks release; do not substitute a local build, subset,
HTTP 200 or earlier green SHA. An unrelated failure is not an exemption:
compare it with a suitable base and repair it separately. Do not repeatedly
rerun CI without a relevant change or evidence of infrastructure failure.

Routine commits and sync can be requested independently, but a request to
merge, publish or deploy is not a waiver of this gate. Publish only with
explicit authorization and release evidence tying the artifact to the
reviewed candidate. If the platform changes the commit SHA at merge, verify
that the shipped source tree is identical to the checked/reviewed tree, or
rerun required verification for the actual release candidate.

## Required safeguards

- Inspect the relevant sections of `.opencode/context/neonprint-business-context.md`
  and the canonical source before changing or assessing domain behavior.
- Never silently expand scope. Any required out-of-scope change returns to the
  user for approval.
- Preserve unrelated local changes. Record `git status --short` and baseline
  commit in the task record (Fast) or manifest (Standard) before editing; do not reset, stash, revert or overwrite
  changes not made by this task.
- Never expose secrets or use service-role credentials in browser code.
- Never run destructive production operations, remote migrations, deletes, purge,
  deploys or external writes unless the user explicitly requests them.
- A reviewer must compare the original request, plan, evidence and actual
  `git diff`, not merely accept passing tests.

## Environments and project conventions

- Local development runs against the staging Supabase project
  (`docs/environments.md`, `docs/staging-setup.md`). Never point `.env.local`
  at production; keep `NEONPRINT_DEV_STRICT=1` and verify with `npm run env:check`.
- Database changes are applied and verified in staging before production.
  `supabase/baseline/` bootstraps a new environment; `supabase/migrations/`
  holds changes only.
- Vercel Preview must never use production data: keep
  `ENFORCE_PREVIEW_ISOLATION=1` in the Preview scope.
- Edge functions that authenticate internally declare `verify_jwt = false` in
  `supabase/config.toml` (`browser-push`, `purge-old-orders`), matching production.
- Architecture reference: `docs/architecture.md`. A change that alters an
  architectural decision adds or supersedes an ADR in `docs/adr/` in the same PR.
- Realtime subscriptions go through `src/utils/realtimeCoordinator.js`; do not
  call `supabase.channel(...)` directly in components (ADR-0003).
- In new code, errors shown to users go through `toUserMessage`
  (`src/utils/userFacingError.js`) instead of rendering raw `error.message`.
- Date-only values (`YYYY-MM-DD`) are displayed with `toDisplayDate`
  (`src/utils/constants.js`), never `new Date("YYYY-MM-DD")`.
- New CSS selectors carry their screen or component prefix; do not add global
  rules to page stylesheets (ADR-0004).
- UI is built from reusable components (ADR-0008): pages only compose; shared
  pieces live in `src/components/workbench/` or `src/components/ui/` and adapt by
  props/slots. Do not copy their markup into a page or declare components in `src/pages/`.

## Commit and remote synchronization on explicit request

Commit and remote synchronization are never automatic. When the user explicitly
requests them, the Orchestrator performs them directly after OpenCode asks for
approval of the relevant Git command; a `SHIP` verdict is not required for this
operational request.

- Stage only task-owned paths with `git add -- <paths>` by default. When the user
  explicitly requests **all changes**, use `git add -A`; otherwise never use
  broad staging or `git commit -a`.
- Inspect `git status` and staged `git diff` before committing. Do not include
  `.env*`, Playwright artifacts, task evidence or unrelated local changes.
- `fetch`, `pull` and `push` require an explicit user request and approval.
- Never use `push --force`, `reset`, `rebase`, `stash`, history rewriting or
  remote deletion. Stop and report merge conflicts or non-fast-forward state.
- If the user does not provide a commit message, use a concise message describing
  only the reviewed task.

## Completion standard

Report changed files, actual checks and limitations. Use `READY FOR PR` for
local work that is verified for review, and `SHIP` only after the final PR gate.
Use `NEEDS WORK` or `BLOCK` for unmet or failed required checks.
