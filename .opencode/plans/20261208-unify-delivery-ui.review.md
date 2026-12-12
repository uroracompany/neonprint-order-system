# Independent plan review — 20261208-unify-delivery-ui

VERDICT: READY FOR EXECUTION

## Rationale
The plan maps the requested Designer parity onto the actual Delivery structure: current Delivery separates a dashboard with a six-order ready subset from a filtered Orders view, exposes profile/notification pages through Sidebar and mobile navigation, and uses a centered modal for order details. The proposed single workbench, compact header and right-side drawer match the request without expanding into data or permission changes.

## Scope and acceptance review
- The plan explicitly removes the Profile and Notifications pages, Sidebar, mobile navigation, greeting and recent-six subset while retaining the header notification dropdown consistent with Designer.
- It preserves Delivery-specific metrics, all five existing filters, result count, pagination, cards, empty/error/loading handling and responsive behavior.
- It explicitly protects delivery confirmation, payment eligibility, archive/restore, rework handoff, realtime and existing notification actions.
- Affected application scope is narrowly bounded to `src/pages/page-delivery.jsx` and `src/css-components/page-delivery.css`, with dedicated coverage in `src/__tests__/delivery-unified-workbench.test.jsx`.
- API, schema and authorization behavior are excluded. The review must account for the pre-existing dirty edits to Delivery voucher rendering and NotificationCenter push props and must not overwrite them.

## Risks and conditions
1. Ensure NotificationCenter no longer presents a dead “Ver todas” destination after the dedicated Notifications page is removed.
2. Verify all Delivery-only actions remain in the drawer footer and keep their existing disabled/payment/archival gates.
3. Use Delivery-scoped CSS selectors where shared `pd-*` selectors may collide with Designer styles.
4. Review final diff relative to the original dirty worktree; do not claim pre-existing changes as part of this task.

These conditions are concrete implementation and QA checks, not blockers. No material ambiguity remains.