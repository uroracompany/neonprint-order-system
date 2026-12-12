VERDICT: READY FOR EXECUTION

## Rationale

The final fail-closed clarification resolves the remaining ambiguity in the Production authorization fallback and aligns with the agreed receipt semantics:

- If `orders.invoice_payment IS NULL`, `authorize_order_for_production` may locate and validate the exact `payment_version` from the trusted, order-specific no-receipt audit event. Approved no-receipt settlement and partial-payment writers leave this field NULL for the no-receipt path.
- If `invoice_payment IS NOT NULL`, the function must validate that exact reference for that order using `quote_has_uploaded_payment_receipt`. A verified reference follows receipt-backed authorization. An invalid non-NULL reference fails closed before event-history lookup, even if an old event matches the current invoice number.

This preserves valid receipt and no-receipt behavior while preventing a contradictory stale reference from borrowing evidence from an earlier payment cycle. It is consistent with the previous rule that invalid stored receipt references are cleared by the settlement writer. The plan adds explicit tests for NULL/trusted event success, verified receipt success, invalid non-NULL same-invoice historical event rejection, and stale proof reentry rejection.

Earlier invariants remain in the plan: code required whenever proof is required; exact event-version continuity across nonfinancial updates; fresh proof for a new paid transition; PG17-compatible settlement body; atomic exact receipt validation; and accessible row keyboard controls. The Production function must retain its signature and all role, assignment, stale-version, state/archive/block, asset, side-effect and grant behavior. This scoped migration-level correction does not conflict with the user's approval to settle credit without uploading a receipt when the authorized transaction records audit proof.

## Baseline

- Commit: `b3e82ee094fe03dc4ff6a88b3e7d498796d36027`.
- Worktree contains extensive pre-existing changes. Preserve unrelated paths and the existing untracked `supabase/migrations/20261207150249_quote_cashier_payment_without_receipt.sql`.
- Implementation was explicitly authorized by “Please implement the plan”; no-receipt credit settlement was approved with transaction-bound evidence.

## Assumptions

- SQL NULL is the authoritative representation for a no-receipt payment when using event fallback; blank/non-NULL invalid references do not receive the fallback.
- The trusted event version is used only to support an already-settled paid order through operational edits, not to authorize a new financial transition.
- Existing Production RPC grants and guards must be preserved exactly; no remote/production DB operation is authorized.

## Validation

- Read business context, analysis, updated durable plan, execution spec, task continuity review and final task `review.md`.
- Verified canonical receipt helper is bound to both order ID and exact reference.
- Compared existing Production RPC behavior (which currently passes mutable `v_order.updated_at` into proof validation) with the updated fail-closed contract.
- Confirmed plan acceptance/tests separate NULL event fallback from non-NULL canonical verification and explicitly reject invalid reference plus historical same-invoice event.
- Confirmed the durable plan and run spec are both marked `READY FOR EXECUTION` and retain all earlier test/review gates.

Proceed under the updated plan. Do not modify the pre-existing draft migration or unrelated local work. SHIP remains contingent on the actual implementation satisfying both fallback branches, PG17/runtime and focused checks, Security Audit, Visual QA, Food Taster and final Reviewer.
