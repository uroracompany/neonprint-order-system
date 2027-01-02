// Says which registered client an order belongs to. Control de caja chooses one of the list; Diseño registers the new ones.
import { useRef, useState } from "react";
import OrderSummaryRow from "../orders/OrderSummaryRow";
import BoardWindow from "../workbench/BoardWindow";
import ClientSearch from "../workbench/orderforms/ClientSearch";
import { PersonLabel } from "../workbench/PersonOption";
import { formatPhoneForDisplay } from "../../utils/clients";

const NOBODY_RECENT = [];

export default function LinkClientWindow({ order, clients, loading, onSearch, busy, onClose, onConfirm }) {
  const [query, setQuery] = useState("");
  const [client, setClient] = useState(null);
  const searchRef = useRef(null);
  return (
    <BoardWindow
      title="Elegir cliente registrado"
      stage="quote"
      busy={busy}
      initialFocusRef={searchRef}
      onClose={onClose}
      footer={(
        <div className="bw-buttons bw-buttons--end">
          <button type="button" className="bw-button bw-button--soft" disabled={busy} onClick={onClose}>Volver</button>
          <button type="button" className="bw-button" disabled={busy || !client} onClick={() => onConfirm(client)}>
            {busy ? "Guardando…" : "Guardar cliente"}
          </button>
        </div>
      )}
    >
      <div className="bw-form">
        <OrderSummaryRow order={order} />
        <div className="bw-field">
          <span className="bw-label">Cliente</span>
          {client ? (
            <div className="bw-chosen">
              <PersonLabel name={client.name || "Sin nombre"} detail={formatPhoneForDisplay(client.phone)} />
              <button type="button" className="bw-link" disabled={busy} onClick={() => setClient(null)}>Cambiar</button>
            </div>
          ) : (
            <ClientSearch
              inputRef={searchRef}
              query={query}
              onQueryChange={setQuery}
              clients={clients}
              loading={loading}
              recentClientIds={NOBODY_RECENT}
              onSearch={onSearch}
              onPick={setClient}
            />
          )}
        </div>
        <p className="bw-hint">Después de guardarlo no se puede cambiar.</p>
      </div>
    </BoardWindow>
  );
}
