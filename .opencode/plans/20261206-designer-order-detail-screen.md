# Designer order detail screen — Implementation Plan

**Plan ID:** `20261206-designer-order-detail-screen`  
**Original request:** Replace the modal opened by “Ver orden” in Diseñador with its own clean, coherent, functional section showing all necessary order details.  
**Baseline commit:** `b3e82ee094fe03dc4ff6a88b3e7d498796d36027`  
**STATUS: DRAFT** — explicit execution authorized; execution run revalidated current worktree.

## Summary

Render the selected order as a full-content screen inside `/designer`, replacing the dashboard list until the user returns. Preserve list search, filters, view mode, pagination and scroll. Retain all existing detail content, Designer actions, data query and authorization boundaries.

## Implementation changes

- Adapt the detail view in `src/pages/page-designer.jsx` from custom overlay to semantic in-flow content with a heading and accessible “Volver a órdenes” action. Render it inside the dashboard content branch when `selectedOrder` exists; remove the standalone overlay render. Back handling invalidates pending detail fetches, clears selection and restores dashboard scroll.
- Adapt `src/css-components/page-designer.css` to fit the page content area, use one scroll container, preserve existing tokens and sections, and support keyboard focus and narrow viewports. Remove fixed overlay and modal sizing assumptions.
- Update directly affected tests under `src/__tests__/` and add focused behavior coverage. Do not add routes, change reads/permissions, modify APIs or database contracts, or perform unrelated cleanup.

## Acceptance and tests

- “Ver orden” opens the selected order as a screen, not a modal; “Volver a órdenes” restores search, filters, view mode, page and scroll.
- Existing progress, summary, tracking, work/order details, files, references, history, loading/error behavior and authorized Designer actions remain available.
- Cover keyboard-accessible navigation, responsive layout, existing file/preview/history/tracker contracts, and stale request cancellation.
- Tester: run focused Vitest tests plus `npm run lint`, `npm run security:check`, `npm run build`, and `npm run test`.
- Visual QA is required. Security audit is not applicable unless implementation changes permission/data boundaries. Playwright is not required unless explicitly requested.
- Food Taster independently runs required checks and records PASS before final Reviewer.

## Risks and safeguards

- `src/pages/page-designer.jsx`, its stylesheet and many tests already contain local changes. Preserve them; execution manifest records the initial status, and baseline copies are stored in this run.
- Keep `designer_id` scoping and all existing permission gates unchanged. No production actions or external writes.

## Files

- `src/pages/page-designer.jsx`
- `src/css-components/page-designer.css`
- Focused Designer detail tests in `src/__tests__/`
