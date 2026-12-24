// Créditos of the admin: clients with credit orders. Follow-up only; settling a credit belongs to Caja. `detail` is the
// open client, shown instead of the list so coming back keeps the search, the tab and the page.
import { useMemo, useState } from "react";
import WorkbenchDataTable, { WorkbenchNameCell } from "../workbench/WorkbenchDataTable";
import WorkbenchListSection from "../workbench/WorkbenchListSection";
import usePagedRows from "../../hooks/usePagedRows";
import { Icons } from "../../utils/icons";
import { normalizeText } from "../../utils/constants";

const TABS = [
  { id: "pending", label: "Pendientes", title: "Clientes con créditos pendientes", icon: Icons.Receipt, matches: (group) => group.pendingCount > 0 },
  { id: "settled", label: "Al día", title: "Clientes sin créditos pendientes", icon: Icons.Check, matches: (group) => group.pendingCount === 0 },
  { id: "all", label: "Todos", title: "Todos los clientes con crédito", icon: Icons.Users, matches: () => true },
];

const matchesSearch = (group, query) => !query || [
  group.client?.name,
  group.client?.phone,
  ...group.invoices.flatMap((item) => [item.invoiceNumber, item.order_id]),
].some((value) => normalizeText(value).includes(query));

export default function AdminCreditsModule({ groups, loading, error, onRetry, onOpenClient, formatCreditDate, detail = null }) {
  const [search, setSearch] = useState("");
  const [tabId, setTabId] = useState("pending");
  const tab = TABS.find((item) => item.id === tabId);
  const query = normalizeText(search);
  const found = useMemo(() => groups.filter((group) => matchesSearch(group, query)), [groups, query]);
  const matching = found.filter(tab.matches);
  const { rows, pagination } = usePagedRows(matching, `${tabId}|${query}`);

  if (detail) return detail;

  const columns = [
    { id: "client", header: "Cliente", className: "td-name", render: ({ client }) => <WorkbenchNameCell name={client?.name || "Cliente sin nombre"} detail={client?.phone || "Sin teléfono"} /> },
    { id: "pending", header: "Créditos", render: ({ pendingCount }) => <span className={`acm-badge ${pendingCount > 0 ? "warning" : "success"}`}>{pendingCount > 0 ? `${pendingCount} pendiente${pendingCount === 1 ? "" : "s"}` : "Al día"}</span> },
    { id: "oldest", header: "Más antiguo", className: "td-date", hideBelow: "phone", render: ({ oldestIssuedAt }) => formatCreditDate(oldestIssuedAt) },
    { id: "newest", header: "Más reciente", className: "td-date", hideBelow: "laptop", render: ({ newestIssuedAt }) => formatCreditDate(newestIssuedAt) },
  ];

  return (
    <WorkbenchListSection
      kicker="Seguimiento por cliente"
      title={tab.title}
      pagination={matching.length > 0 ? pagination : null}
      filters={{
        search,
        onSearchChange: setSearch,
        searchPlaceholder: "Buscar por cliente, teléfono, factura u orden...",
        searchLabel: "Buscar créditos",
        countIcon: false,
        countContent: `${matching.length} cliente${matching.length === 1 ? "" : "s"}`,
        showClear: Boolean(search),
        onClear: () => setSearch(""),
        categories: TABS.map(({ id, label, icon, matches }) => ({ id, label, icon, count: found.filter(matches).length })),
        activeCategory: tabId,
        onCategoryChange: setTabId,
        categoriesLabel: "Estado de los créditos",
        countsPending: loading && groups.length === 0,
        countsFailed: Boolean(error),
      }}
    >
      <WorkbenchDataTable
        columns={columns}
        rows={rows}
        getRowId={(group) => group.client?.id}
        getRowLabel={(group) => `Ver créditos de ${group.client?.name || "cliente sin nombre"}`}
        onOpenRow={(group) => onOpenClient(group.client?.id)}
        loading={loading && groups.length === 0}
        loadingLabel="Cargando créditos..."
        error={error}
        onRetry={onRetry}
        emptyMessage={search ? "No hay clientes que coincidan con la búsqueda." : "No hay créditos en esta lista."}
      />
    </WorkbenchListSection>
  );
}
