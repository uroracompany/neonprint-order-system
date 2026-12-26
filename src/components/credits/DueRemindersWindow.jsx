// The clients that must be called now. It opens by itself; closing it leaves the reminders as they are.
// - reminders: [{ id, remind_at, note, client, invoices }]. savingId: the one that is being marked.
import { countInvoices } from "../../utils/quoteCreditView";
import { formatMoment } from "../../utils/orderStage";
import BoardNote from "../workbench/BoardNote";
import BoardWindow from "../workbench/BoardWindow";
import "./credits.css";

export default function DueRemindersWindow({ reminders, savingId = null, problem = "", onClose, onReview, onAttend }) {
  const isSaving = savingId !== null;
  return (
    <BoardWindow
      title={reminders.length === 1 ? "Toca llamar a un cliente" : `Toca llamar a ${reminders.length} clientes`}
      stage="quote"
      busy={isSaving}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={isSaving} onClick={onClose}>Más tarde</button>
        </div>
      )}
    >
      <ul className="cr-list" aria-label="Recordatorios">
        {reminders.map((reminder) => (
          <li key={reminder.id}>
            <p className="cr-list__name"><b>{reminder.client?.name || "Cliente sin nombre"}</b><small>{formatMoment(reminder.remind_at)}</small></p>
            {reminder.note && <p>{reminder.note}</p>}
            {reminder.invoices?.length > 0 && <p className="bw-muted">{countInvoices(reminder.invoices.length)} por cobrar</p>}
            <div className="cr-list__buttons">
              <button type="button" className="bw-button bw-button--ghost" disabled={isSaving} onClick={() => onReview(reminder)}>Ver facturas</button>
              <button type="button" className="bw-button" disabled={isSaving} onClick={() => onAttend(reminder)}>{savingId === reminder.id ? "Guardando…" : "Ya lo llamé"}</button>
            </div>
          </li>
        ))}
      </ul>
      {problem && <BoardNote>{problem}</BoardNote>}
    </BoardWindow>
  );
}
