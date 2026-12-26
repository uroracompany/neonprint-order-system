// Archives an order after asking. Every section with an order list uses it; it opens when it gets an `order`. `hint`: where it goes.
import ConfirmWindow from "../workbench/ConfirmWindow";
import OrderSummaryRow from "./OrderSummaryRow";

export default function ArchiveOrderWindow({ order, hint = "Sale de tu lista principal. La encuentras después en Archivadas.", onClose, onConfirm, loading }) {
  if (!order) return null;
  return (
    <ConfirmWindow
      title="¿Archivar esta orden?"
      hint={hint}
      confirmLabel="Archivar orden"
      busyLabel="Archivando…"
      busy={loading}
      onConfirm={onConfirm}
      onClose={onClose}
    >
      <OrderSummaryRow order={order} />
    </ConfirmWindow>
  );
}
