// Marks invoices as paid, which cannot be undone. `target`: { client, items }, the chosen ones; it shrinks if one of them
// changes. Mount it with the client's id as key.
import { useId, useState } from "react";
import { formatCreditAge, getCreditAgeDays } from "../../utils/creditAging";
import { getMoment } from "../../utils/orderStage";
import { countInvoices } from "../../utils/quoteCreditView";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";

const describe = (item) => [getMoment(item.creditIssuedAt).day, formatCreditAge(getCreditAgeDays(item.creditIssuedAt))].filter(Boolean).join(", ");

export default function SettleWindow({ target, saving, problem, onClose, onConfirm }) {
  const [note, setNote] = useState("");
  const formId = useId();
  const count = countInvoices(target.items.length);
  const submit = (event) => {
    event.preventDefault();
    if (!saving && target.items.length) onConfirm(note.trim());
  };
  return (
    <BoardWindow
      title={target.items.length ? `Saldar ${count}` : "No quedan facturas por saldar"}
      subtitle={target.client.name || "Cliente sin nombre"}
      stage="quote"
      busy={saving}
      closeOnBackdrop={!note}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={saving} onClick={onClose}>Volver</button>
          {target.items.length > 0 && <button type="submit" form={formId} className="bw-button" disabled={saving}>{saving ? "Guardando…" : `Saldar ${count}`}</button>}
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
            <label className="bw-field">
              <span className="bw-label">Nota (opcional)</span>
              <textarea className="bw-input bw-textarea" rows={2} placeholder="Ej. Pagó por transferencia" value={note} disabled={saving} onChange={(event) => setNote(event.target.value)} />
            </label>
            <BoardNote tone="sales" role="note">No se puede deshacer. Confirma que el cliente ya pagó.</BoardNote>
          </>
        )}
      </form>
    </BoardWindow>
  );
}
