// Marks invoices as paid, which cannot be undone. `target`: { client, items }, the chosen ones; it shrinks if one of them
// changes. `debt`: what they owe together, in words. `asksMethod`: some have amounts, so each payment says how it was made. Mount it with the client's id as key.
import { useId, useState } from "react";
import { formatCreditAge, getCreditAgeDays } from "../../utils/creditAging";
import { getMoment } from "../../utils/orderStage";
import { countInvoices } from "../../utils/quoteCreditView";
import { METHOD_OPTIONS } from "../../utils/invoiceView";
import ChoiceField from "../workbench/ChoiceField";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";

// Of today, the day and the age say the same.
const describe = (item) => [...new Set([getMoment(item.creditIssuedAt).day, formatCreditAge(getCreditAgeDays(item.creditIssuedAt))])].filter(Boolean).join(", ");

export default function SettleWindow({ target, debt = "", asksMethod = false, saving, problem, onClose, onConfirm }) {
  const [note, setNote] = useState("");
  const [method, setMethod] = useState("");
  const formId = useId();
  const count = countInvoices(target.items.length);
  const canSettle = !saving && target.items.length > 0 && (!asksMethod || Boolean(method));
  const submit = (event) => {
    event.preventDefault();
    if (canSettle) onConfirm({ notes: note.trim(), method: asksMethod ? method : null });
  };
  return (
    <BoardWindow
      title={target.items.length ? `Saldar ${count}` : "No quedan facturas por saldar"}
      subtitle={[target.client.name || "Cliente sin nombre", debt].filter(Boolean).join(" · ")}
      stage="quote"
      busy={saving}
      closeOnBackdrop={!note}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={saving} onClick={onClose}>Volver</button>
          {target.items.length > 0 && <button type="submit" form={formId} className="bw-button" disabled={!canSettle}>{saving ? "Guardando…" : `Saldar ${count}`}</button>}
        </div>
      )}
    >
      <form id={formId} className="bw-form" onSubmit={submit}>
        {problem && <BoardNote>{problem}</BoardNote>}
        {target.items.length > 0 && (
          <>
            <ul className="bw-rows cr-settle" aria-label="Facturas que se van a saldar">
              {target.items.map((item) => <li key={item.order_id} className="bw-row"><b>{item.invoiceNumber}</b><small>{describe(item)}</small></li>)}
            </ul>
            {asksMethod && <ChoiceField label="Forma de pago" value={method} options={METHOD_OPTIONS} disabled={saving} onChange={setMethod} />}
            <label className="bw-field">
              <span className="bw-label">Nota (opcional)</span>
              <textarea className="bw-input bw-textarea" rows={2} placeholder="Ej. Pagó todo junto" value={note} disabled={saving} onChange={(event) => setNote(event.target.value)} />
            </label>
            <BoardNote tone="sales" role="note">No se puede deshacer. Confirma que el cliente ya pagó.</BoardNote>
          </>
        )}
      </form>
    </BoardWindow>
  );
}
