// The green tag of an order that changed without whoever has it: by default, what Administración did.
import "./ChangeNotice.css";

export default function OrderReviewBadge({ label = "Cambió Administración" }) {
  return <span className="cn-tag">{label}</span>;
}
