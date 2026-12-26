import { useState } from "react";
import { getNow } from "../../utils/serverTime";
import "./NewOrderBadge.css";

const JUST_NOW_MS = 30_000;
const isJustNow = (at) => Boolean(at) && Math.abs(getNow() - new Date(at)) < JUST_NOW_MS;

// Owner decisions 2026-12-16 and 2026-12-26: a new order is not marked with a "Nueva" badge. The card or table row that
// contains this marker turns green instead, always green (NewOrderBadge.css; OrderBoard.css for the order board). The word
// stays for screen readers only.
// - at: when it arrived. If that was just now, the board also shows it arriving.
// Call sites may still pass `compact`; it no longer changes anything.
export default function NewOrderBadge({ at }) {
  const [isArriving] = useState(() => isJustNow(at));
  return <span className={`np-new-order-marker${isArriving ? " is-arriving" : ""}`}>Orden nueva</span>;
}
