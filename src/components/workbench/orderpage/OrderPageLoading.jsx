// The page of an order while it is being read: its shape, without data.
import "./OrderPage.css";

const Blank = ({ className = "" }) => <div className={`op-card op-blank ${className}`.trimEnd()}><i className="ob-skeleton" /><i className="ob-skeleton" /></div>;

export default function OrderPageLoading() {
  return (
    <div className="ob-root op" role="status" aria-label="Cargando la orden">
      <div className="op-top"><i className="ob-skeleton op-blank__name" /></div>
      <div className="op-grid">
        <div className="op-work"><Blank /><Blank /><Blank className="op-wide" /></div>
        <div className="op-side"><Blank /></div>
      </div>
    </div>
  );
}
