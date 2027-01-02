// Cobros: who owes, with the message to remind them, and every invoice. Confirming a payment belongs to Control de caja.
// - tab: "credits" or "invoices". onTab(tab, options).
import AdminInvoicesModule from "../admin-invoices/AdminInvoicesModule";
import Segments from "../workbench/Segments";
import AdminDebtors from "./AdminDebtors";
import "./Admin.css";

const VIEWS = [{ value: "credits", label: "Quién debe" }, { value: "invoices", label: "Facturas" }];

export default function AdminMoney({ userId, tab, onTab, onMessage, onOpenOrder }) {
  const choice = <Segments label="Qué ver" options={VIEWS} value={tab} onChange={(value) => onTab(value)} />;
  if (tab === "credits") return <AdminDebtors userId={userId} choice={choice} onOpenInvoice={(id) => onTab("invoices", { invoice: id })} onOpenOrder={onOpenOrder} />;
  return <AdminInvoicesModule userId={userId} choice={choice} onMessage={(type, text) => onMessage(text, type)} />;
}
