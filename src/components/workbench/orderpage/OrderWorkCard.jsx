// What has to be made, on yellow: a field for whoever writes it, and plain text for whoever only reads it, so that nobody
// tries to write there. `field`: what a textarea takes. `empty`: { title, hint } while there is nothing to read.
// `message`: a short line under it; `children`: its button. `wide`: it takes the whole row.
import BoardNote from "../BoardNote";
import OrderEmpty from "./OrderEmpty";
import OrderPageCard from "./OrderPageCard";

export default function OrderWorkCard({ order, partRef, readOnly = false, wide = false, value, empty, message = "", error = "", children, ...field }) {
  const details = [order.material, order.termination_type].map((text) => String(text || "").trim()).filter(Boolean).join(" · ");
  let work = <textarea className="bw-input bw-textarea op-text" aria-label="Descripción del trabajo" value={value} {...field} />;
  if (readOnly) work = value.trim() ? <p className="op-read">{value}</p> : <OrderEmpty icon="text" {...empty} />;
  return (
    <OrderPageCard ref={partRef} note title="Trabajo" className={wide ? "op-wide" : undefined}>
      {work}
      {details && <p className="bw-muted">{details}</p>}
      {error && <BoardNote>{error}</BoardNote>}
      {(message || children) && (
        <div className="op-foot-row">
          {message && <p>{message}</p>}
          {children}
        </div>
      )}
    </OrderPageCard>
  );
}
