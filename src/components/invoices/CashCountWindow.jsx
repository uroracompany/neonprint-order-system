// The day of Control de caja: how much was received by each person in each way, to count it against the drawer, and every payment of that day
// below. For Control de caja and Administración. Mount it to open it.
import { useCallback, useState } from "react";
import { useLatestRead } from "../../hooks/useLatestRead";
import { getCashCount } from "../../services/invoicesService";
import { getCashCountOf } from "../../utils/cashCount";
import { getMinimumDeliveryDate, isValidDateKey } from "../../utils/deliveryDate";
import { formatPayment, getMethodLabel } from "../../utils/invoiceView";
import { formatMoney } from "../../utils/money";
import { getMoment } from "../../utils/orderStage";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import TextField from "../workbench/TextField";
import "./invoices.css";

function PaymentList({ title, payments }) {
  return (
    <section className="iv-count__list">
      <h3>{title}</h3>
      <ul className="iv-payments">
        {payments.map((payment) => (
          <li key={payment.id}>
            <b>{formatPayment(payment)}</b>
            <span>{[payment.client_name, getMethodLabel(payment.method), payment.reference].filter(Boolean).join(", ")}</span>
            <small>{[getMoment(payment.received_at).time, payment.received_by_name, payment.billing_code || payment.invoice_code].filter(Boolean).join(" · ")}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Mount it with the day as key, so that one day is never shown with the numbers of another.
function CashCountDay({ day }) {
  const { data, failed, refresh } = useLatestRead(useCallback(() => getCashCount(day), [day]), { name: "el cuadre del día" });
  if (failed) return <BoardNote action={{ label: "Reintentar", onClick: refresh }}>No se pudo leer el cuadre. Revisa tu conexión.</BoardNote>;
  if (!data) return <p className="bw-muted" role="status">Sumando los pagos…</p>;
  const { ways, people, amounts, total, counted, voided } = getCashCountOf(data);
  return (
    <>
      {counted.length === 0 && <p className="iv-note">Ese día no se registró ningún pago.</p>}
      {counted.length > 0 && (
        <>
          <table className="iv-table iv-count">
            <thead><tr><th scope="col">Quién cobró</th>{ways.map((way) => <th key={way.value} scope="col">{way.label}</th>)}<th scope="col">Total</th></tr></thead>
            <tbody>
              {people.map((person) => (
                <tr key={person.id || "none"}>
                  <th scope="row">{person.name}</th>
                  {ways.map((way) => <td key={way.value} data-label={way.label}>{formatMoney(person.amounts[way.value])}</td>)}
                  <td data-label="Total">{formatMoney(person.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="iv-table__total">
                <th scope="row">Total del día</th>
                {ways.map((way) => <td key={way.value} data-label={way.label}>{formatMoney(amounts[way.value])}</td>)}
                <td data-label="Total">{formatMoney(total)}</td>
              </tr>
            </tfoot>
          </table>
          <PaymentList title={counted.length === 1 ? "1 movimiento" : `${counted.length} movimientos`} payments={counted} />
        </>
      )}
      {voided.length > 0 && <PaymentList title="No cuentan: su factura se anuló" payments={voided} />}
    </>
  );
}

export default function CashCountWindow({ onClose }) {
  const today = getMinimumDeliveryDate();
  const [day, setDay] = useState(today);
  const isDay = isValidDateKey(day) && day <= today;
  return (
    <BoardWindow
      title="Cuadre del día"
      subtitle="Lo que se recibió, por persona y por forma de pago"
      stage="quote"
      wide
      onTop
      onClose={onClose}
    >
      <div className="iv-count__day"><TextField label="Día" type="date" max={today} value={day} invalid={!isDay} onChange={setDay} /></div>
      {isDay ? <CashCountDay key={day} day={day} /> : <p className="bw-muted">Elige un día que ya pasó, o el de hoy.</p>}
    </BoardWindow>
  );
}
