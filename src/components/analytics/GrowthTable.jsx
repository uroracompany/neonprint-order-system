// How much the business grows today and in each period until now. rows: presentAnalytics().growth. hasMoney: there are invoices.
import { roundThousands } from "../../utils/businessSummaryView";
import ChangeNote from "../admin/ChangeNote";

const NO_MOVE = { change: null, text: "Sin comparación" };

export default function GrowthTable({ rows, hasMoney }) {
  return (
    <table className="an-table an-growth">
      <thead><tr><td /><th scope="col">Órdenes</th>{hasMoney && <th scope="col">Facturado</th>}</tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            <th scope="row">{row.name}<small>{row.tail}</small></th>
            <td><b>{row.orders.toLocaleString("en-US")}</b><ChangeNote note={row.ordersMove || NO_MOVE} /></td>
            {hasMoney && <td><b>{roundThousands(row.billed)}</b><ChangeNote note={row.billedMove || NO_MOVE} /></td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
