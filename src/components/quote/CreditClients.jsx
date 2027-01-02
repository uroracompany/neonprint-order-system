// Credits screen of Control de caja: the clients that owe something, first the ones to call. The page owns the data and runs the actions.
// `credits`: useQuoteCredits. `balances`: what is owed of each order that has an invoice with amounts. `list`: { search, category, stat }, kept by the page so that a notice can choose what is seen.
import { useDeferredValue, useMemo } from "react";
import { useBoardLayout } from "../../hooks/useBoardLayout";
import { getPlainPageOptions } from "../../utils/boardPageOptions";
import { getPageWindow } from "../../utils/pageWindow";
import { CREDIT_LIST, filterCreditClients, presentCreditClient, summarizeCredits } from "../../utils/quoteCreditView";
import OrderBoard from "../workbench/orderboard/OrderBoard";
import OrderToolbar from "../workbench/orderboard/OrderToolbar";
import StatFilters from "../workbench/orderboard/StatFilters";
import BoardNote from "../workbench/BoardNote";
import CreditClientCard from "./CreditClientCard";
import { CREDIT_COLUMNS } from "./creditColumns";
import "../credits/credits.css";

// What each counter shows.
const STAT_CATEGORIES = { clients: "open", invoices: "open", due: "due", settled: "settled" };
const CLIENTS = ["cliente", "clientes"];

const EMPTY = {
  open: { title: "Nadie te debe facturas", text: "Aparecen aquí cuando registras un pago a crédito." },
  due: { title: "Ningún recordatorio venció", text: "Aquí verás a quién toca llamar." },
  clear: { title: "Todavía nadie está al día", text: "Aquí verás los clientes que ya saldaron todo." },
  settled: { title: "Todavía no hay facturas saldadas", text: "Aquí verás los clientes que ya pagaron alguna." },
  all: { title: "Todavía no hay facturas a crédito", text: "Aparecen aquí cuando registras un pago a crédito." },
};

function getMessage({ error, search, category, hasClients, onRetry, onClear, onClearSearch }) {
  if (error) return { icon: "offline", tone: "returned", title: "No pudimos cargar los créditos", text: "Revisa tu conexión a internet y vuelve a intentarlo.", actions: [{ label: "Reintentar", onClick: onRetry }] };
  if (search) {
    return {
      icon: "noResults", tone: "quote", title: `No encontramos «${search}»`,
      text: category === "all" ? "Prueba con otro nombre, con el teléfono o con la factura." : "Puede estar en otra categoría, o prueba con otro nombre.",
      actions: [category === "all" ? { label: "Borrar búsqueda", onClick: onClearSearch } : { label: "Buscar en todos", onClick: onClear }],
    };
  }
  return { icon: "check", tone: "delivery", ...EMPTY[category], actions: category === "all" || !hasClients ? [] : [{ label: "Ver todos los clientes", onClick: onClear }] };
}

export default function CreditClients({ credits, balances, userId, list, onListChange, onAction, busy }) {
  const { groups, loading, error, staleProblem, remindersProblem, ready, now, refresh } = credits;
  const { category, stat } = list;
  const search = useDeferredValue(list.search).trim();
  const { page, setPage, viewMode, changeViewMode, changeCardColumns, pageOptions } = useBoardLayout("quote-credits", userId, getPlainPageOptions);

  const summary = useMemo(() => summarizeCredits(groups), [groups]);
  const matching = useMemo(() => filterCreditClients(groups, { search, category }), [category, groups, search]);
  const shown = getPageWindow({ ...pageOptions, page, total: matching.length });
  const { offset, limit } = shown;
  const views = matching.slice(offset, offset + limit)
    .map((group) => presentCreditClient(group, { ready, remindersReady: !remindersProblem, now, balances }));

  // Searching or filtering always starts again from page 1.
  const change = (patch) => {
    onListChange({ ...list, stat: null, ...patch });
    setPage(1);
  };
  const count = (value) => (loading || error ? "—" : value);
  const problem = staleProblem || (!error && remindersProblem);

  return (
    <div className="ob-root">
      <StatFilters
        busy={loading}
        active={stat}
        label="Resumen: toca un número para ver esos clientes"
        onToggle={(id) => change(stat === id ? CREDIT_LIST : { search: "", category: STAT_CATEGORIES[id], stat: id })}
        stats={[
          { id: "clients", label: "Clientes por cobrar", hint: "Tienen facturas a crédito", value: count(summary.clients), icon: "user", tone: "quote" },
          { id: "invoices", label: "Facturas pendientes", hint: "Sin saldar", value: count(summary.invoices), icon: "receipt", tone: "sales" },
          { id: "due", label: "Recordatorio vencido", hint: "Toca llamar al cliente", value: count(summary.due), icon: "clock", tone: "returned" },
          { id: "settled", label: "Facturas saldadas", hint: "En el historial", value: count(summary.settled), icon: "check", tone: "delivery" },
        ]}
      />
      <OrderToolbar
        items={CLIENTS}
        search={list.search}
        onSearchChange={(value) => change({ search: value })}
        searchPlaceholder="Buscar cliente, factura u orden"
        viewMode={viewMode}
        onViewModeChange={changeViewMode}
        activeCategory={category}
        onCategoryChange={(value) => change({ category: value })}
        categories={[
          { id: "open", label: "Por cobrar", count: count(summary.clients) },
          { id: "due", label: "Recordatorio vencido", count: count(summary.due) },
          { id: "clear", label: "Al día", count: count(summary.clear) },
          { id: "all", label: "Todos", count: count(summary.all) },
        ]}
      />
      {problem && <BoardNote action={{ label: "Reintentar", onClick: () => refresh() }}>{problem}</BoardNote>}
      <OrderBoard
        items="clientes"
        renderCard={(props) => <CreditClientCard {...props} />}
        columns={CREDIT_COLUMNS}
        views={views}
        viewMode={viewMode}
        loading={loading}
        skeletonCount={pageOptions.pageSize}
        message={error || (!loading && matching.length === 0) ? getMessage({
          error,
          search,
          category,
          hasClients: groups.length > 0,
          onRetry: () => refresh(),
          onClear: () => change({ category: "all" }),
          onClearSearch: () => change({ search: "" }),
        }) : null}
        onAction={onAction}
        busy={busy}
        onCardColumnsChange={changeCardColumns}
        pagination={{ page: shown.page, totalPages: shown.totalPages, total: matching.length, from: offset + 1, to: offset + views.length, onPageChange: setPage }}
      />
    </div>
  );
}
