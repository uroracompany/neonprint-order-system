// "Quién debe": each client with what they owe, the oldest debt first. `choice`: what changes to the invoices.
import { useMemo, useState } from "react";
import { useInvoiceList } from "../../hooks/useInvoiceList";
import { useLatestRead } from "../../hooks/useLatestRead";
import useOrdersRealtimeSync from "../../hooks/useOrdersRealtimeSync";
import { listDebtors, listOpenCredits } from "../../services/adminBusinessService";
import { getDebtors, getRemindUrl, presentDebtor } from "../../utils/adminClientView";
import { countDays } from "../../utils/adminOrderView";
import { formatMoney } from "../../utils/money";
import BoardWindow from "../workbench/BoardWindow";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import { doColumn, factColumn, nameColumn } from "./AdminColumns";
import AdminTable from "./AdminTable";
import AdminTiles from "./AdminTiles";
import "../workbench/orderpage/OrderPage.css";
import "./Admin.css";

const COLUMNS = [
  nameColumn("Cliente"),
  factColumn("debt", "Debe", (view) => view.debt),
  factColumn("count", "Facturas", (view) => view.count),
  factColumn("age", "La más vieja", (view) => view.age, { isTag: true }),
  doColumn("Ver lo que debe"),
];

function DebtorWindow({ debtor, onOpen, onClose }) {
  const view = presentDebtor(debtor);
  const href = getRemindUrl(debtor);
  return (
    <BoardWindow
      title={debtor.client}
      stage="quote"
      wide
      onClose={onClose}
      footer={href && (
        <div className="bw-buttons bw-buttons--end">
          <a className="bw-button" href={href} target="_blank" rel="noopener noreferrer"><BoardIcon name="whatsapp" size={17} />Recordarle por WhatsApp</a>
        </div>
      )}
    >
      <AdminTiles tiles={[{ label: "Debe", value: view.debt, alert: true }, { label: "Facturas", value: view.count }, { label: "La más vieja", value: view.age.text, alert: view.age.alert }]} />
      <ul className="ad-rows">
        {debtor.invoices.map((invoice) => (
          <li key={invoice.id}>
            <p><b>{invoice.amount === null ? "Crédito sin monto" : formatMoney(invoice.amount)}</b><small>{invoice.code}, {invoice.days ? `hace ${countDays(invoice.days)}` : "de hoy"}</small></p>
            <button type="button" className="op-button" aria-label={`Ver ${invoice.code}`} onClick={() => onOpen(invoice)}>{invoice.orderId ? "Ver orden" : "Ver factura"}</button>
          </li>
        ))}
      </ul>
    </BoardWindow>
  );
}

export default function AdminDebtors({ userId, choice, onOpenInvoice, onOpenOrder }) {
  const invoices = useInvoiceList(userId);
  const credits = useLatestRead(listOpenCredits, { name: "los créditos" });
  const clients = useLatestRead(listDebtors, { name: "los teléfonos de quienes deben" });
  useOrdersRealtimeSync({ userId, scope: "admin-debtors", refreshOrders: () => Promise.all([credits.refresh(), clients.refresh()]).then((read) => read.every(Boolean)) });
  const [open, setOpen] = useState(null);
  const loading = (!invoices.loaded && !invoices.failed) || credits.loading || clients.loading;
  const debtors = useMemo(() => getDebtors(invoices.all, credits.data || [], clients.data || []), [clients.data, credits.data, invoices.all]);
  const views = useMemo(() => debtors.map(presentDebtor), [debtors]);
  const total = debtors.reduce((sum, debtor) => sum + debtor.owed, 0);
  return (
    <div className="ob-root">
      <div className="ad-bar">
        {choice}
        {!loading && total > 0 && <p>Te deben {formatMoney(total)} en total</p>}
      </div>
      <AdminTable
        items="clientes"
        screen="admin-debtors"
        userId={userId}
        columns={COLUMNS}
        views={loading ? [] : views}
        loading={loading}
        failed={Boolean((invoices.failed && !invoices.loaded) || credits.failed)}
        onRetry={() => { void invoices.refresh(); void credits.refresh(); }}
        empty={{ title: "Nadie te debe", text: "Aquí salen las facturas que Caja no ha cobrado completas." }}
        onAction={(_action, debtor) => setOpen(debtor)}
      />
      {open && <DebtorWindow debtor={open} onOpen={(invoice) => (invoice.orderId ? onOpenOrder(invoice.orderId) : onOpenInvoice(invoice.id))} onClose={() => setOpen(null)} />}
    </div>
  );
}
