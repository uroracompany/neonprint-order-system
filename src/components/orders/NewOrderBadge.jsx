import "./NewOrderBadge.css";

// Owner decision 2026-12-16: a new order is no longer marked with a "Nueva" badge. The card (or table row) that
// contains this marker glows green instead (NewOrderBadge.css). The word stays for screen readers only.
// Call sites may still pass `compact`; it no longer changes anything.
export default function NewOrderBadge() {
  return <span className="np-new-order-marker">Orden nueva</span>;
}
