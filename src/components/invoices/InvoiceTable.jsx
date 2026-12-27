// What an invoice charges, to read. `invoice`: with its items.
import { formatAmount, formatMoney } from "../../utils/money";

export default function InvoiceTable({ invoice }) {
  const discount = Number(invoice.discount);
  const subtotal = Number(invoice.total) + discount;
  return (
    <table className="iv-table">
      <thead><tr><th scope="col">Descripción</th><th scope="col">Cantidad</th><th scope="col">Precio</th><th scope="col">Importe</th></tr></thead>
      <tbody>
        {invoice.items.map((item) => (
          <tr key={item.position}>
            <td>{item.description}</td>
            <td data-label="Cantidad">{formatAmount(Number(item.quantity))}</td>
            <td data-label="Precio">{formatMoney(item.unit_price)}</td>
            <td>{formatMoney(item.amount)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        {discount > 0 && (
          <>
            <tr><th scope="row" colSpan={3}>Subtotal</th><td>{formatMoney(subtotal)}</td></tr>
            <tr><th scope="row" colSpan={3}>Descuento</th><td>- {formatMoney(discount)}</td></tr>
          </>
        )}
        <tr className="iv-table__total"><th scope="row" colSpan={3}>Total</th><td>{formatMoney(invoice.total)}</td></tr>
      </tfoot>
    </table>
  );
}
