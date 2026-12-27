// Reminds from time to time that there are invoices to collect, and who owes them.
// - clients: [{ id, name, phone, count }]. again: when it will come back, in words.
import { formatPhoneForDisplay } from "../../utils/clients";
import { countInvoices } from "../../utils/quoteCreditView";
import BoardWindow from "../workbench/BoardWindow";
import "./credits.css";

export default function PendingCreditsWindow({ clients, again, saving = false, onClose, onReview }) {
  const total = clients.reduce((sum, client) => sum + client.count, 0);
  return (
    <BoardWindow
      title={`Tienes ${countInvoices(total)} por cobrar`}
      subtitle={`De ${clients.length} ${clients.length === 1 ? "cliente" : "clientes"}`}
      stage="quote"
      busy={saving}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={saving} onClick={onClose}>{saving ? "Guardando…" : "Entendido"}</button>
          <button type="button" className="bw-button" disabled={saving} onClick={onReview}>Ver clientes</button>
        </div>
      )}
    >
      <ul className="cr-list" aria-label="Clientes por cobrar">
        {clients.map((client) => (
          <li key={client.id}>
            <p className="cr-list__name"><b>{client.name || "Cliente sin nombre"}</b><small>{countInvoices(client.count)}</small></p>
            {client.phone && <p className="bw-muted">{formatPhoneForDisplay(client.phone)}</p>}
          </li>
        ))}
      </ul>
      <p className="bw-muted">{again}</p>
    </BoardWindow>
  );
}
