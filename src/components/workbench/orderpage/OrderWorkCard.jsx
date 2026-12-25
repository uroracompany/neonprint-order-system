// What has to be made, on yellow. Whoever only reads it sees the same field. `field`: what a textarea takes. `message`: a
// short line under it; `children`: its button.
import BoardNote from "../BoardNote";
import OrderPageCard from "./OrderPageCard";

export default function OrderWorkCard({ order, partRef, message = "", error = "", children, ...field }) {
  const details = [order.material, order.termination_type].map((value) => String(value || "").trim()).filter(Boolean).join(" · ");
  return (
    <OrderPageCard ref={partRef} note title="Trabajo">
      <textarea
        className="bw-input bw-textarea op-text"
        aria-label="Descripción del trabajo"
        aria-describedby={message ? "op-work-message" : undefined}
        {...field}
      />
      {details && <p className="bw-muted">{details}</p>}
      {error && <BoardNote>{error}</BoardNote>}
      {(message || children) && (
        <div className="op-foot-row">
          {message && <p id="op-work-message">{message}</p>}
          {children}
        </div>
      )}
    </OrderPageCard>
  );
}
