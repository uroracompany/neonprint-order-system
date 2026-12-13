# Planner — 20261208-unify-delivery-ui

1. Refactor only the Delivery page shell: remove Sidebar, mobile navigation and Profile/Notifications render branches; simplify title and header to the compact Designer pattern. Keep NotificationCenter and all notification handlers except the dead view-all navigation.
2. Render the Delivery-specific metric cards above the single workbench on the initial route. Remove the greeting and recent six ready orders. Move the existing search, status, client, archive, overdue filters, result count, card list and pagination into that workbench. Preserve state/filter semantics.
3. Restyle Delivery cards using the Designer card layout conventions while retaining existing fields, status/payment/assignment badges, blocked-payment warning, archive/restore and delivery actions.
4. Restyle OrderDetailModal as a right-side full-height drawer patterned after Designer's drawer; preserve delivery detail sections, footer actions, rework overlay, payment gate, archive behavior, and the existing voucher link/image change.
5. Adjust Delivery CSS responsively and remove only selectors rendered obsolete by removed shell/views. Avoid broad CSS cleanup.
6. Add focused tests for the unified page structure and retention of Delivery action/payment contracts; update only the dedicated new test file.
7. Run targeted tests, lint/build/security checks, then Visual QA and Food Taster; perform independent review of original request, plan, evidence, and final scoped diff.

## Interfaces
No API, schema, permission, or data-shape changes. React page-level tab state can be removed if no longer used. Existing handlers/hooks remain where their behavior is still surfaced.

## Edge cases
- Empty/error/loading order lists remain handled by current renderOrderList.
- Archived orders retain restore behavior; active orders preserve archive permissions.
- Completed orders with partial payment remain blocked; credit/paid remain eligible.
- Narrow screens keep header actions and card actions operable without horizontal overflow.
- Rework sub-dialog keeps its current focus and close behavior.

## Checks
Focused Delivery tests; npm run lint; npm run security:check; npm run build; Visual QA for desktop and narrow viewport; Food Taster independently reruns required checks; Reviewer returns SHIP/NEEDS WORK/BLOCK.

## Assumptions
- Keep NotificationCenter dropdown in the header as the Designer reference does.
- Reuse existing Delivery metrics and all filter semantics; only centralize and restyle them.
## Plan metadata

- Plan ID: 20261208-unify-delivery-ui
- Baseline: b3e82ee094fe03dc4ff6a88b3e7d498796d36027
- Status: DRAFT
- Affected files: src/pages/page-delivery.jsx; src/css-components/page-delivery.css; src/__tests__/delivery-unified-workbench.test.jsx
- Required specialist checks: Visual QA; no Security Audit unless the implementation changes access/data boundaries.
- Playwright: NOT REQUIRED
