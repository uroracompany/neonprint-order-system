// Clientes: what each one buys and owes and since when they have not ordered. `filter`: the page keeps it, so that Inicio can open the
// ones that stopped. onCreateOrder(client), onOpenOrder(id).
import { useDeferredValue, useMemo, useState } from "react";
import { useLatestRead } from "../../hooks/useLatestRead";
import useOrdersRealtimeSync from "../../hooks/useOrdersRealtimeSync";
import { listClientAccounts } from "../../services/adminBusinessService";
import { CLIENT_FILTERS, countClients, filterClients, presentClient } from "../../utils/adminClientView";
import Segments from "../workbench/Segments";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import ClientWindow from "../workbench/orderforms/ClientWindow";
import { doColumn, factColumn, nameColumn } from "./AdminColumns";
import AdminClientWindow from "./AdminClientWindow";
import AdminTable from "./AdminTable";
import EditClientWindow from "./EditClientWindow";
import "./Admin.css";

const REALTIME_TABLES = ["orders", "clients"];
const COLUMNS = [
  nameColumn("Cliente"),
  factColumn("bought", "Compró en 6 meses", (view) => view.bought),
  factColumn("debt", "Debe", (view) => ({ text: view.debt, alert: view.owes })),
  factColumn("last", "Último pedido", (view) => ({ text: view.last, alert: view.isGone }), { isTag: true }),
  doColumn("Ver el cliente"),
];
const EMPTY = {
  all: { title: "Todavía no hay clientes", text: "Agrega el primero." },
  gone: { title: "Nadie ha dejado de venir", text: "Aquí salen los que pidieron 3 veces o más y llevan más de 45 días sin volver." },
  owes: { title: "Nadie te debe", text: "Aquí salen los que tienen algo por pagar." },
  retired: { title: "Nadie está de baja", text: "Aquí salen los que quitaste de la lista." },
};

export default function AdminClients({ userId, filter, onFilterChange, onMessage, onCreateOrder, onOpenOrder }) {
  const accounts = useLatestRead(listClientAccounts, { name: "los clientes" });
  useOrdersRealtimeSync({ userId, scope: "admin-clients", refreshOrders: accounts.refresh, tables: REALTIME_TABLES });
  const [search, setSearch] = useState("");
  const written = useDeferredValue(search).trim();
  // { key: "client" | "edit" | "add", view }.
  const [dialog, setDialog] = useState(null);
  const views = useMemo(() => (accounts.data || []).map((account) => presentClient(account)), [accounts.data]);
  const counts = useMemo(() => countClients(views), [views]);
  const listed = useMemo(() => filterClients(views, { filter, search: written }), [filter, views, written]);
  const closeDialog = () => setDialog(null);
  const saved = (message) => {
    closeDialog();
    onMessage(message);
    void accounts.refresh();
  };

  return (
    <div className="ob-root">
      <div className="ad-bar">
        <label className="ob-search">
          <BoardIcon name="search" size={20} />
          <input type="search" aria-label="Buscar un cliente" placeholder="Buscar por nombre o teléfono" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <Segments
          label="Qué clientes ver"
          value={written ? "" : filter}
          options={CLIENT_FILTERS.filter(({ value }) => value !== "retired" || counts.retired || filter === "retired").map((option) => ({ ...option, count: accounts.data ? counts[option.value] : undefined }))}
          onChange={(value) => { setSearch(""); onFilterChange(value); }}
        />
        <button type="button" className="ob-primary" onClick={() => setDialog({ key: "add" })}><BoardIcon name="plus" size={17} strokeWidth={2.6} />Agregar cliente</button>
      </div>
      <AdminTable
        key={`${filter}-${written}`}
        items="clientes"
        screen="admin-clients"
        userId={userId}
        columns={COLUMNS}
        views={listed}
        loading={accounts.loading}
        failed={accounts.failed}
        onRetry={accounts.refresh}
        empty={written ? { icon: "noResults", tone: "quote", title: `No encontramos «${written}»`, text: "Prueba con otro nombre o con el teléfono." } : EMPTY[filter]}
        onAction={(_action, account) => setDialog({ key: "client", view: presentClient(account) })}
      />
      {dialog?.key === "add" && (
        <ClientWindow
          userId={userId}
          onClose={closeDialog}
          onCreateOrder={(client) => { closeDialog(); onCreateOrder(client); }}
          onDone={(client, { reusedExisting }) => saved(reusedExisting ? `${client.name} ya estaba en los clientes` : `${client.name} quedó guardado`)}
        />
      )}
      {dialog?.key === "client" && <AdminClientWindow view={dialog.view} onEdit={() => setDialog({ ...dialog, key: "edit" })} onOpenOrder={onOpenOrder} onSaved={saved} onMessage={onMessage} onClose={closeDialog} />}
      {dialog?.key === "edit" && <EditClientWindow client={dialog.view.order} onSaved={() => saved("Cambios guardados")} onClose={closeDialog} />}
    </div>
  );
}
