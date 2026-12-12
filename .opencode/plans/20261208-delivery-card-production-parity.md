# Planner — 20261208-delivery-card-production-parity

1. Keep the `.dlv-workbench` white surface for heading/count and filters only. Move `.dlv-workbench-body` after the closing workbench element so the card list, skeleton/empty states and pagination sit below as an independent sibling region.
2. Give the independent card region a Delivery-scoped class with transparent background, no border, no radius and no shadow; retain only spacing needed to align cards with the existing workbench.
3. Reshape Delivery card markup to mirror Production's header, two-column field layout and footer hierarchy while preserving Delivery fields: order code/date, status/payment/return indicators, client/description, seller/type, payment warning, primary delivery or restore action, detail and archive actions.
4. Reuse Production's visual tokens/values (`#dbe3ef` border, 14px radius, white card, restrained shadow, typography/spacing, icon action dimensions) through Delivery-scoped styles. Do not modify Production CSS or business handlers.
5. Set only the enabled primary “Registrar entrega” action to the same `#091127` fill and white text/icon as Production's “Ver orden”; retain disabled treatment and all current title/ARIA labels.
6. Add a focused test-first contract covering sibling structure, transparent grid wrapper, card field/action preservation, and primary color. Verify desktop/mobile rendering statically and preserve existing changes.

## Interfaces
No API/type/schema changes. No business-rule or action-handler changes.

## Tests
- Main heading/filter surface and card container are siblings; grid container has no visible panel treatment.
- Card contains required Delivery status/payment/date and customer data.
- Enabled primary action is dark navy with white contents; blocked action stays disabled.
- Re-run relevant Delivery workflow tests to confirm payment and archive gates are unchanged.
- `npm run lint`, `npm run security:check`, `npm run build`, Visual QA; Playwright not required.

## Assumptions
- Keep icon-only secondary actions with `title`/`aria-label` as in Production's visual treatment, while preserving accessible names and handlers.
- Use Production aesthetics via scoped CSS and existing stylesheet; do not alter Production.
## Plan metadata

- Plan ID: 20261208-delivery-card-production-parity
- Baseline: b3e82ee094fe03dc4ff6a88b3e7d498796d36027
- Status: DRAFT
- Affected files: src/pages/page-delivery.jsx; src/css-components/page-delivery.css; src/__tests__/delivery-card-production-parity.test.jsx
- Required specialist check: Visual QA
- Playwright: NOT REQUIRED