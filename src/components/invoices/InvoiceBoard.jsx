// The list of invoices of Control de facturación, Caja and Administración, on the shared board. The page owns the data and runs the actions.
// - list: useInvoiceList. filters: { search, category }, kept by the page because the search also asks the database.
// - collects: Caja. reviews: Control. screen: where the view (cards or table) is remembered. onlyTable: there are no cards to choose.
import { useDeferredValue, useMemo } from "react";
import { useBoardLayout } from "../../hooks/useBoardLayout";
import { getPlainPageOptions, getTablePageOptions } from "../../utils/boardPageOptions";
import { INVOICE_LIST, filterInvoices, presentInvoice, sortReviews, summarizeInvoices } from "../../utils/invoiceView";
import { formatMoney } from "../../utils/money";
import { getPageWindow } from "../../utils/pageWindow";
import BoardNote from "../workbench/BoardNote";
import OrderBoard from "../workbench/orderboard/OrderBoard";
import OrderToolbar from "../workbench/orderboard/OrderToolbar";
import StatFilters from "../workbench/orderboard/StatFilters";
import InvoiceCard from "./InvoiceCard";
import { INVOICE_COLUMNS } from "./invoiceColumns";
// The tags of an invoice are the ones of its page.
import "../workbench/orderpage/OrderPage.css";

const INVOICES = ["factura", "facturas"];
const CATEGORIES = [["all", "Todas"], ["review", "Por revisar"], ["sent", "Por cobrar"], ["partial", "Pago parcial"], ["credit", "A crédito"], ["paid", "Pagadas"], ["returned", "Devueltas"], ["void", "Anuladas"]];
// These ones show only when there is something in them.
const OCCASIONAL = ["credit", "void"];
const REVIEW_CATEGORIES = [["all", "Todas"], ["review", "Por revisar"], ["sent", "En Caja"], ["returned", "Devueltas"], ["void", "Anuladas"]];

const EMPTY = {
  all: { title: "Aquí verás las facturas", text: "Llegan cuando Diseño las envía." },
  review: { title: "No hay facturas por revisar", text: "Aparecen aquí cuando Diseño las envía." },
  sent: { title: "No hay facturas por cobrar", text: "Aparecen aquí cuando Diseño las envía." },
  reviewed: { title: "Todavía no hay facturas revisadas hoy", text: "Las que pasen hoy a Caja aparecen aquí." },
  partial: { title: "Ninguna factura debe el resto", text: "Aquí verás las que solo pagaron una parte." },
  today: { title: "Todavía no hay pagos de hoy", text: "Las facturas que se cobren hoy aparecen aquí." },
  credit: { title: "No hay facturas a crédito", text: "Aparecen aquí cuando Caja da un crédito." },
  paid: { title: "Todavía no hay facturas pagadas", text: "Aquí verás las del último mes. Las anteriores se buscan por su número o su cliente." },
  returned: { title: "No hay facturas devueltas", text: "Aquí verás las que esperan una corrección." },
  void: { title: "No hay facturas anuladas", text: "Aquí verás las del último mes." },
};

function getMessage({ failed, search, category, onRetry, onChange }) {
  if (failed) return { icon: "offline", tone: "returned", title: "No pudimos cargar las facturas", text: "Revisa tu conexión a internet y vuelve a intentarlo.", actions: [{ label: "Reintentar", onClick: onRetry }] };
  if (search) {
    return {
      icon: "noResults", tone: "quote", title: `No encontramos «${search}»`,
      text: category === "all" ? "Prueba con otro nombre, con el teléfono o con el número de la factura." : "Puede estar en otra categoría, o prueba con otro nombre.",
      actions: [category === "all" ? { label: "Borrar búsqueda", onClick: () => onChange({ search: "" }) } : { label: "Buscar en todas", onClick: () => onChange({ category: "all" }) }],
    };
  }
  return { icon: "check", tone: "delivery", ...EMPTY[category], actions: category === "all" ? [] : [{ label: "Ver todas las facturas", onClick: () => onChange({ category: "all" }) }] };
}

export default function InvoiceBoard({ list, filters, onFiltersChange, userId, screen, collects = false, reviews = false, onlyTable = false, getBadge, onAction, busy = false }) {
  const { all, collectedToday, creditBalance, loaded, loading, failed, refresh } = list;
  const { category } = filters;
  const search = useDeferredValue(filters.search).trim();
  const { page, setPage, viewMode, changeViewMode, changeCardColumns, pageOptions } = useBoardLayout(screen, userId, onlyTable ? getTablePageOptions : getPlainPageOptions);

  // The counters are of what is always here; what a search brings does not move them.
  const summary = useMemo(() => summarizeInvoices(list.invoices), [list.invoices]);
  const matching = useMemo(() => {
    const found = filterInvoices(all, { search, category });
    return reviews ? sortReviews(found) : found;
  }, [all, category, reviews, search]);
  const shown = getPageWindow({ ...pageOptions, page, total: matching.length });
  const views = matching.slice(shown.offset, shown.offset + shown.limit).map((invoice) => presentInvoice(invoice, { collects, reviews }));

  // Searching or filtering always starts again from page 1.
  const change = (patch) => {
    onFiltersChange({ ...filters, ...patch });
    setPage(1);
  };
  const known = (value) => (loaded ? value : "—");
  const isBroken = failed && !loaded;
  const stats = reviews ? [
    { id: "review", label: "Por revisar", hint: "Facturas que llegaron", value: known(summary.review), icon: "receipt", tone: "sales" },
    { id: "sent", label: "En Caja", hint: "Esperan el pago", value: known(summary.sent), icon: "cash", tone: "quote" },
    { id: "returned", label: "Devueltas", hint: "Esperan su corrección", value: known(summary.returned), icon: "back", tone: "returned" },
    { id: "reviewed", label: "Hechas hoy", hint: "Pasaron a Caja", value: known(summary.reviewed), icon: "check", tone: "delivery" },
  ] : [
    { id: "sent", label: "Por cobrar", hint: "Facturas que llegaron", value: known(summary.sent), icon: "cash", tone: "quote" },
    { id: "partial", label: "Pago parcial", hint: "Falta cobrar el resto", value: known(summary.partial), icon: "clock", tone: "sales" },
    { id: "today", label: "Cobrado hoy", hint: `En ${summary.today} ${summary.today === 1 ? "factura" : "facturas"}`, value: known(formatMoney(collectedToday)), icon: "receipt", tone: "delivery" },
    { id: "credit", label: "A crédito", hint: `En ${summary.debtors} ${summary.debtors === 1 ? "cliente" : "clientes"}`, value: known(formatMoney(creditBalance)), icon: "user", tone: "production" },
  ];

  return (
    <div className="ob-root">
      <StatFilters
        busy={loading}
        active={!search && stats.some(({ id }) => id === category) ? category : null}
        label="Resumen: toca un número para ver esas facturas"
        onToggle={(id) => change(category === id && !search ? INVOICE_LIST : { search: "", category: id })}
        stats={stats}
      />
      <OrderToolbar
        items={INVOICES}
        search={filters.search}
        onSearchChange={(value) => change({ search: value })}
        searchPlaceholder="Buscar cliente, número de factura u orden"
        viewMode={viewMode}
        onViewModeChange={onlyTable ? undefined : changeViewMode}
        activeCategory={category}
        onCategoryChange={(value) => change({ category: value })}
        categories={(reviews ? REVIEW_CATEGORIES : CATEGORIES)
          .filter(([id]) => (!OCCASIONAL.includes(id) && (reviews || id !== "review")) || summary[id] > 0 || category === id)
          .map(([id, label]) => ({ id, label, count: known(summary[id]) }))}
      />
      {failed && loaded && <BoardNote action={{ label: "Reintentar", onClick: refresh }}>No se pudieron actualizar las facturas. Puede faltar algo nuevo.</BoardNote>}
      <OrderBoard
        items="facturas"
        renderCard={(props) => <InvoiceCard {...props} />}
        columns={INVOICE_COLUMNS}
        views={views}
        viewMode={onlyTable ? "table" : viewMode}
        loading={loading}
        skeletonCount={pageOptions.pageSize}
        message={isBroken || (loaded && !matching.length) ? getMessage({ failed: isBroken, search, category, onRetry: refresh, onChange: change }) : null}
        onAction={onAction}
        getBadge={getBadge}
        busy={busy}
        onCardColumnsChange={changeCardColumns}
        pagination={{ page: shown.page, totalPages: shown.totalPages, total: matching.length, from: shown.offset + 1, to: shown.offset + views.length, onPageChange: setPage }}
      />
    </div>
  );
}
