// The page of a client that owes something: its invoices, when to call it and, on the right, what to settle. Mount it with the
// client's id as key, inside BoardPage; the page of Control de caja runs the actions.
// - onSettle(group, items), onRemind(group), onAttend(reminder), onViewInvoice(invoice): `invoice` is presentCreditInvoice.
import { useMemo, useState } from "react";
import { getMoment } from "../../utils/orderStage";
import { countInvoices, presentCreditClient, presentCreditInvoice } from "../../utils/quoteCreditView";
import { getPageWindow } from "../../utils/pageWindow";
import { matchesText } from "../../utils/orderListFilters";
import BoardNote from "../workbench/BoardNote";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import BoardPagination from "../workbench/orderboard/BoardPagination";
import OrderClientCard from "../workbench/orderpage/OrderClientCard";
import OrderEmpty from "../workbench/orderpage/OrderEmpty";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";
import OrderSummary from "../workbench/orderpage/OrderSummary";
import WorkPage from "../workbench/orderpage/WorkPage";
import "../credits/credits.css";

const PAGE_SIZE = 8;
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function InvoiceRow({ invoice, checked, disabled, isOwn, onCheck, onView }) {
  const { isOpen, canSettle, closing } = invoice;
  // With amounts, what opens is the invoice itself.
  const [label, view] = invoice.amount
    ? ["Ver factura", "Ver la factura"]
    : isOwn ? ["Ver orden", "Ver la orden de la factura"] : ["Ver datos", "Ver los datos de la factura"];
  return (
    <li className={isOpen && checked ? "is-on" : undefined}>
      {isOpen && <input type="checkbox" aria-label={`Saldar la factura ${invoice.invoice}`} checked={checked} disabled={disabled || !canSettle} onChange={onCheck} />}
      <div><b>{invoice.invoice}</b><small>{invoice.amount || "Factura"}</small></div>
      <div className="cr-invoices__more"><b className="ob-code">{invoice.orderCode}</b><small>{invoice.stage || "Orden"}</small></div>
      <div className="cr-invoices__more">
        {closing
          ? <><b>{closing.text}</b><small>{closing.note || `Emitida ${invoice.date}`}</small></>
          : <><b className={invoice.isOld ? "is-old" : undefined}>{invoice.age}</b>{invoice.date !== "hoy" && <small>{invoice.date}</small>}</>}
      </div>
      <button type="button" className="op-button" aria-label={`${view} ${invoice.invoice}`} onClick={onView}>
        <BoardIcon name="eye" size={16} /><span>{label}</span>
      </button>
      {invoice.problem && <p className="cr-invoices__problem">{invoice.problem}</p>}
    </li>
  );
}

export default function CreditClientPage({ group, balances, ready, problem, remindersProblem, authors, now, isOwnOrder, busy, onRetry, onBack, onSettle, onRemind, onAttend, onViewInvoice }) {
  // Everything that can be settled starts chosen; `left` are the ones taken out.
  const [left, setLeft] = useState(() => new Set());
  const [tab, setTab] = useState(group.open.length ? "open" : "closed");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const view = presentCreditClient(group, { ready, remindersReady: !remindersProblem, now, balances });
  const { reminder, isDue, settleable, open, closed } = group;
  const chosen = settleable.filter((item) => !left.has(item.order_id)).toReversed();
  const settled = closed.filter((item) => item.status === "resolved").length;
  const inTab = tab === "open" ? open : closed;
  // The oldest debt is the first to collect; of the closed ones, the last.
  const listed = useMemo(() => (tab === "open" ? inTab.toReversed() : inTab)
    .filter((item) => matchesText(search, [item.invoiceNumber, item.order_id]))
    .map((item) => presentCreditInvoice(item, { names: authors, now, balances })), [authors, balances, inTab, search, tab, now]);
  const shown = getPageWindow({ page, pageSize: PAGE_SIZE, total: listed.length });
  const visible = listed.slice(shown.offset, shown.offset + shown.limit);

  const changeTab = (next) => {
    setTab(next);
    setSearch("");
    setPage(1);
  };
  const toggle = (id) => setLeft((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const reminderAt = reminder && getMoment(reminder.remind_at, new Date(now));
  const oldest = open.length ? presentCreditInvoice(open.find((item) => item.creditIssuedAt === group.oldestOpenIssuedAt) || open.at(-1), { now }) : null;
  const facts = open.length ? [
    ...(view.debt ? [{ label: "Debe", value: view.debt }] : []),
    { label: open.length === 1 ? "Emitida" : "La más antigua", value: oldest.date === "hoy" ? "Hoy" : `${capitalize(oldest.date)}, ${oldest.age.toLowerCase()}` },
    { label: "Recordatorio", value: reminder ? `${isDue ? "Venció" : "Para"} ${isDue ? "" : "el "}${reminderAt.day}`.replace(/el (hoy|mañana)/, "$1") : "Sin recordatorio", late: isDue },
  ] : [];

  return (
    <WorkPage
      title={view.client}
      tags={isDue ? [{ label: "Recordatorio vencido", alert: true }] : []}
      documentTitle={`${view.client} · Créditos`}
      subject={group}
      backLabel="Regresar a los créditos"
      onBack={onBack}
    >
      {(problem || remindersProblem) && <BoardNote action={{ label: "Reintentar", onClick: onRetry }}>{problem || remindersProblem}</BoardNote>}
      <div className="op-grid">
        <div className="op-work">
          <OrderPageCard
            title="Facturas"
            className="op-wide"
            aside={(
              <div className="cr-tabs" role="group" aria-label="Facturas por estado">
                {[["open", "Por cobrar", open], ["closed", "Saldadas", closed]].map(([id, label, items]) => (
                  <button key={id} type="button" className="ob-pill" aria-pressed={tab === id} onClick={() => changeTab(id)}>{label} <span className="ob-pill__count">{items.length}</span></button>
                ))}
              </div>
            )}
          >
            {inTab.length > PAGE_SIZE && (
              <label className="ob-search">
                <BoardIcon name="search" size={20} />
                <input type="search" aria-label="Buscar factura u orden" placeholder="Buscar factura u orden" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
              </label>
            )}
            {visible.length ? (
              <ul className={`cr-invoices${tab === "open" ? "" : " is-closed"}`} aria-label={tab === "open" ? "Facturas por cobrar" : "Facturas saldadas"}>
                {visible.map((invoice) => (
                  <InvoiceRow
                    key={invoice.id}
                    invoice={invoice}
                    checked={invoice.canSettle && !left.has(invoice.id)}
                    disabled={busy || !ready}
                    isOwn={isOwnOrder(invoice.item.order_id)}
                    onCheck={() => toggle(invoice.id)}
                    onView={() => onViewInvoice(invoice)}
                  />
                ))}
              </ul>
            ) : (
              <OrderEmpty
                icon="receipt"
                wide
                title={search ? `No encontramos «${search}»` : tab === "open" ? "No debe ninguna factura" : "Todavía no ha saldado ninguna"}
                hint={search ? "Prueba con otro número." : tab === "open" ? "Las que pagó están en Saldadas." : "Aparecen aquí cuando las saldas."}
              />
            )}
            <BoardPagination {...shown} items="facturas" total={listed.length} from={shown.offset + 1} to={shown.offset + visible.length} onPageChange={setPage} />
          </OrderPageCard>
          {open.length > 0 && (
            <OrderPageCard
              title="Recordatorio"
              className="op-wide"
              aside={reminder && <span className={`op-tag${isDue ? " is-alert" : ""}`}>{`${isDue ? "Venció " : ""}${reminderAt.day}, ${reminderAt.time}`}</span>}
            >
              <p className="cr-note">{reminder?.note || "Nadie ha quedado en llamar a este cliente."}</p>
              <div className="op-foot-row">
                {reminder && authors[reminder.created_by] && <p className="bw-muted">Lo escribió {authors[reminder.created_by]}.</p>}
                <button type="button" className="op-button op-foot" disabled={busy || view.quick[0].disabled} title={view.quick[0].reason || undefined} onClick={() => onRemind(group)}>{reminder ? "Cambiar" : "Crear recordatorio"}</button>
                {reminder && (
                  <button type="button" className="op-button op-foot is-soft" disabled={busy || Boolean(remindersProblem)} onClick={() => onAttend(reminder)}>
                    <BoardIcon name="check" size={16} />Ya lo llamé
                  </button>
                )}
              </div>
            </OrderPageCard>
          )}
        </div>
        <aside className="op-side">
          <OrderSummary
            summary={open.length ? { eyebrow: "Por cobrar", title: countInvoices(open.length) } : { eyebrow: "Está al día", title: "No debe nada" }}
            facts={facts}
            primary={open.length ? {
              key: "settle",
              label: chosen.length ? `Saldar ${countInvoices(chosen.length)}` : "Saldar facturas",
              disabled: !ready || !chosen.length,
              reason: view.quick[1].reason || (chosen.length ? "" : "Marca las facturas que ya pagó"),
            } : null}
            onPrimary={() => onSettle(group, chosen)}
            busy={busy}
          />
          <OrderClientCard order={{ client_contact: group.client.phone }} hasReferences={false} facts={[["Facturas saldadas", String(settled)]]} />
        </aside>
      </div>
    </WorkPage>
  );
}
