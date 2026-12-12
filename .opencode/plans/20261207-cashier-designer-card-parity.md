# Caja and Designer Visual Parity Implementation Plan

> **Execution:** Do not implement until the user explicitly asks to execute plan `20261207-cashier-designer-card-parity`.

**Goal:** Align Caja filters and order cards with the supplied Designer visual reference, remove the separate Pagadas metric while retaining Pagadas hoy in its current fifth wide-screen slot, and cap order-card width in both areas.

**Architecture:** Keep the existing per-page React markup and local styles. Reuse Designer's tokens as the visual reference, keep Caja's local filter wrapper, and cap grid tracks in both stylesheets without changing payment behavior or introducing a shared-component refactor.

**Tech Stack:** React 19, Vite, CSS, Vitest/Testing Library.

**Spec:** `.opencode/runs/20261207-cashier-designer-card-parity/analysis.md`

## Global Constraints

- Preserve existing order and payment semantics, including the paid-today event query.
- Keep `.pq-order-filter-groups` local to Caja and prevent vertical flex growth.
- Preserve unrelated dirty worktree changes.
- This artifact is plan-only; a later explicit request naming this plan is required before implementation.

---

## Task 1: Remove the separate Pagadas metric

**Files:**
- Modify `src/pages/page-quote.jsx`.
- Update `src/__tests__/page-quote-order-loading.test.jsx` and, if it asserts metric order, `src/__tests__/quote-card-pagination.test.js`.

- [ ] Remove only the Pagadas metric object.
- [ ] Keep Crédito pendiente and Pagadas hoy in their existing relative order, with Pagadas hoy as the last visible metric. Leave its query, loading state, and error behavior untouched.
- [ ] On wide layouts, leave the former Pagadas grid cell empty and keep Crédito pendiente in column four and Pagadas hoy in column five. Collapse the layout-only spacer at the existing tablet/mobile breakpoints so the remaining cards reflow without a large blank row.
- [ ] Keep the five-column wide Caja metric grid and its existing tablet/mobile column breakpoints; show four metric cards plus one empty layout cell on wide screens.
- [ ] Add/update assertions for the four labels, the aria-hidden/noninteractive wide-screen spacer and its responsive collapse, and the Pagadas hoy loading/error states.

## Task 2: Match Caja filters to Designer

**Files:**
- Modify `src/css-components/page-quote.css`.
- Update `src/__tests__/quote-card-pagination.test.js` and `src/__tests__/page-quote-order-loading.test.jsx`.

- [ ] Keep all current filter options and handlers.
- [ ] Apply Designer's bordered light controls, icon spacing, consistent sizing, and dark active category styling.
- [ ] Keep the filter groups left-aligned and allow them to wrap into additional rows at constrained widths. Prevent horizontal overflow.
- [ ] Preserve the local `.pq-order-filter-groups` wrapper and ensure it does not grow along the column's vertical axis.
- [ ] Update tests to assert the current local wrapper and visible filter controls rather than `.pd-filter-switch-row`.

## Task 3: Align Caja card border and shadow

**Files:**
- Modify `src/css-components/page-quote.css`.
- Update `src/__tests__/quote-card-pagination.test.js` and, if style assertions overlap, `src/__tests__/designer-cards-default-layout.test.js`.

- [ ] Use Designer's `.ps-order-card` border token (`var(--pd-banner-border)`) for Caja cards.
- [ ] Remove default and hover box shadows from Caja cards; do not add a hover lift or darker border.
- [ ] Preserve card contents, badges, payment actions, and radius.
- [ ] Add/update CSS contract assertions for the border and shadow behavior.

## Task 4: Cap card width in Designer and Caja

**Files:**
- Modify `src/css-components/page-designer.css` and `src/css-components/page-quote.css`.
- Update `src/__tests__/designer-card-pagination.test.js`, `src/__tests__/designer-cards-default-layout.test.js`, and `src/__tests__/quote-card-pagination.test.js`.

- [ ] Replace the unbounded `1fr` max track on both `.ps-cards-grid` rules with a responsive track capped at 360px; keep its minimum no wider than the available container.
- [ ] Align unused row space to the start so one card stays at the cap instead of stretching across the screen.
- [ ] Preserve current gaps, pagination placement, and small-screen single-column behavior.
- [ ] Update tests to assert the width cap in both stylesheets and cover one card, multiple cards, and a viewport narrower than the minimum track.

## Later verification

- Run the focused test files listed above, focused ESLint for changed JSX, `security:check`, and build.
- Run Visual QA at wide, tablet, and narrow widths and compare both pages against the screenshots.
- Run Food Taster and independent Reviewer after required checks pass.
- Do not run Playwright unless explicitly requested.

## Risks and calls

- The user clarified that Pagadas hoy stays in its current position. Preserve its fifth visual grid slot on wide layouts; reserve the removed Pagadas cell as a noninteractive spacer and collapse that spacer at narrower breakpoints.
- The 360px card maximum is a proposed token-level starting point; confirm that it fits the card content at desktop and mobile sizes before shipping.
- Execution must preserve all pre-existing dirty files listed in `.opencode/runs/20261207-cashier-designer-card-parity/baseline-status.txt`.

**Task ID:** `20261207-cashier-designer-card-parity`  
**Baseline commit:** `b3e82ee094fe03dc4ff6a88b3e7d498796d36027`  
**Plan review status:** `READY FOR EXECUTION`.

## Execution status

Execution was explicitly requested and completed in `.opencode/runs/20261207-caja-designer-parity-execution/`. The implementation covers the planned UI scope, but the run is `NEEDS WORK`: Food Taster found one failing payment-submodal test and the mandatory workflow stopped before Reviewer. See the execution run's `review.md` and `food-taster-results.md`.
