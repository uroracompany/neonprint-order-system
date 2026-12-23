// Órdenes of the admin: the shared order workbench (Ventas/Diseño) over every order of the system. The page owns the
// data and the actions; this module only shows them.
import { useState } from "react";
import AdminOrderActions from "../orders/AdminOrderActions";
import { DesignerQuickFilter } from "../orders/DesignerOrderTypeFilter";
import { PaymentBadge, StatusBadge } from "../ui/Badge";
import { Pagination } from "../ui/Pagination";
import OrderWorkbenchCard, { WorkbenchCardActions, WorkbenchCardField } from "../workbench/OrderWorkbenchCard";
import WorkbenchFilters from "../workbench/WorkbenchFilters";
import WorkbenchViewToggle from "../workbench/WorkbenchViewToggle";
import { WorkbenchOrderCardsSkeleton, WorkbenchOrderTableSkeleton, WorkbenchOrdersLoadError } from "../workbench/WorkbenchPrimitives";
import { DEFAULT_ORDER_FILTERS } from "../../hooks/useAdminOrderFilters";
import { ARCHIVE_MODULES, canArchiveOrder } from "../../utils/archive";
import { getAvatarInitials } from "../../utils/avatar-initials";
import { NO_CLIENT_FILTER_VALUE, getClientDisplayName } from "../../utils/clients";
import { PAYMENT_COLORS, PAYMENT_STATUS, STATUS_OPTIONS, getOrderStatusConfig, toDisplayDate } from "../../utils/constants";
import { Icons } from "../../utils/icons";
import { describeOrderAttention, getAttentionLabel } from "../../utils/orderAttention";
import "../../css-components/page-production.css";
import "./AdminOrdersModule.css";

const VIEWS = [
  { id: "in_progress", label: "En curso", title: "Órdenes en curso", icon: Icons.Package },
  { id: "overdue", label: "Atrasadas", title: "Órdenes atrasadas", icon: Icons.AlertCircle },
  { id: "stalled", label: "Sin moverse", title: "Más de 7 días en la misma etapa", icon: Icons.Clock },
  { id: "blocked", label: "Bloqueadas", title: "Órdenes bloqueadas", icon: Icons.Lock },
  { id: "delivered", label: "Entregadas", title: "Órdenes entregadas", icon: Icons.Check },
  { id: "all", label: "Todas", title: "Todas las órdenes", icon: Icons.Clipboard },
  { id: "archived", label: "Archivadas", title: "Órdenes archivadas", icon: Icons.Archive },
];
const ATTENTION_TITLE = "Atrasadas o sin moverse";

const STATUS_FILTERS = [
  { value: "all", label: "Todos los estados", triggerLabel: "Todos" },
  ...STATUS_OPTIONS.map((status) => ({ value: status, label: getOrderStatusConfig(status).label })),
];
const PAYMENT_FILTERS = [
  { value: "all", label: "Todos los pagos", triggerLabel: "Todos" },
  { value: "receivable", label: "Por cobrar" },
  ...Object.entries(PAYMENT_COLORS).map(([value, option]) => ({ value, label: option.label })),
];
const DATE_FILTERS = [
  { value: "all", label: "Todas las fechas", triggerLabel: "Todas" },
  { value: "today", label: "Hoy" },
  { value: "week", label: "Últimos 7 días" },
  { value: "month", label: "Últimos 30 días" },
];
// The field or column already says "Pago".
const PAYMENT_LABELS = {
  [PAYMENT_STATUS.PENDING]: "Pendiente",
  [PAYMENT_STATUS.PARTIAL]: "Parcial",
  [PAYMENT_STATUS.CREDIT]: "Crédito",
};
const TABLE_COLUMNS = ["Cliente", "Estado", "Pago", "Vendedor", "Entrega", "Acciones"];

const getClientName = (order) => order.client_name || "Sin cliente";
const getDeliveryLabel = (order) => (
  order.delivery_date ? toDisplayDate(order.delivery_date).toLocaleDateString("es-DO", { day: "2-digit", month: "short" }) : "Por definir"
);

function OrderAlerts({ order }) {
  const attention = describeOrderAttention(order);
  const label = getAttentionLabel(attention);
  return (
    <>
      {order.order_type === "orden 911" && <span className="acm-badge danger">911</span>}
      {order.operational_status === "blocked" && <span className="acm-badge danger">Bloqueada</span>}
      {order.commercial_review_required && <span className="acm-badge warning">Revisión</span>}
      {label && <span className={`acm-badge ${attention.daysOverdue > 0 ? "danger" : "warning"}`}>{label}</span>}
    </>
  );
}

function OrderActions({ order, variant, userId, actions }) {
  const buttonClass = variant === "card" ? "card-action-btn archive" : "table-action-btn archive";
  const archivable = canArchiveOrder(order, ARCHIVE_MODULES.ADMIN, userId);
  return (
    <>
      <AdminOrderActions
        order={order}
        variant={variant}
        onEdit={actions.onEdit}
        onAdvanced={actions.onAdvanced}
        onCancel={actions.onCancel}
        onAuthorizeProduction={actions.onAuthorizeProduction}
        onProduction={actions.onProduction}
        loadingAction={actions.loading}
        operationalBusy={actions.busy}
      />
      {archivable && (
        <button type="button" className={buttonClass} title="Archivar orden" aria-label="Archivar orden" onClick={(event) => { event.stopPropagation(); actions.onArchive(order); }}>
          <Icons.Archive />
        </button>
      )}
    </>
  );
}

function OrdersTable({ orders, loading, emptyMessage, sellerName, onOpen, renderActions }) {
  const openFromRow = (event, order) => {
    if (event.target?.closest?.("button, a, [data-row-action]")) return;
    if (event.type === "keydown") {
      if (!["Enter", " "].includes(event.key)) return;
      event.preventDefault();
    }
    onOpen(order);
  };
  return (
    <div className="ps-panel">
      <div className="ps-table-wrap" aria-busy={loading}>
        <table className="ps-table ao-table">
          <thead><tr>{TABLE_COLUMNS.map((column) => <th key={column}>{column}</th>)}</tr></thead>
          <tbody>
            {loading && <WorkbenchOrderTableSkeleton rows={8} columns={TABLE_COLUMNS.length} />}
            {!loading && orders.length === 0 && <tr><td colSpan={TABLE_COLUMNS.length} className="ps-table-empty">{emptyMessage}</td></tr>}
            {!loading && orders.map((order) => (
              <tr
                key={order.id}
                className="row-hover ps-order-row"
                tabIndex={0}
                aria-label={`Ver detalles de la orden ${order.id.slice(0, 8)} de ${getClientName(order)}`}
                onClick={(event) => openFromRow(event, order)}
                onKeyDown={(event) => openFromRow(event, order)}
              >
                <td className="td-pad td-name">
                  <div className="ps-client-cell">
                    <span className="acm-avatar acm-avatar-small">{getAvatarInitials(order.client_name)}</span>
                    <span className="ps-client-cell-main">
                      <strong title={getClientName(order)}>{getClientName(order)}</strong>
                      <small>#{order.id.slice(0, 8).toUpperCase()}{order.invoice_number ? ` · Factura ${order.invoice_number}` : ""}</small>
                    </span>
                  </div>
                </td>
                <td className="td-pad"><div className="ao-badges"><StatusBadge status={order.status} className="ps-badge" showDot={false} bordered /><OrderAlerts order={order} /></div></td>
                <td className="td-pad"><PaymentBadge status={order.payment_status} className="ps-badge" bordered labelOverride={PAYMENT_LABELS[order.payment_status]} /></td>
                <td className="td-pad">{sellerName(order)}</td>
                <td className="td-pad td-date">{getDeliveryLabel(order)}</td>
                <td className="td-pad td-actions" data-row-action>
                  <div className="table-actions">
                    <button type="button" className="table-action-btn view" onClick={() => onOpen(order)} title="Ver detalles" aria-label="Ver detalles"><Icons.Eye /></button>
                    {renderActions(order, "table")}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function OrdersCards({ orders, emptyMessage, sellerName, onOpen, renderActions }) {
  return (
    <div className="ps-cards-grid">
      {orders.length === 0 && <p className="ps-table-empty ps-order-cards-empty">{emptyMessage}</p>}
      {orders.map((order) => (
        <OrderWorkbenchCard
          key={order.id}
          order={order}
          onOpen={() => onOpen(order)}
          orderType={order.order_type === "orden 911" ? "911" : "normal"}
          badges={<OrderAlerts order={order} />}
          fields={(
            <>
              <WorkbenchCardField icon={Icons.Money} label="Pago"><PaymentBadge status={order.payment_status} className="acm-badge" bordered labelOverride={PAYMENT_LABELS[order.payment_status]} /></WorkbenchCardField>
              <WorkbenchCardField icon={Icons.User} label="Vendedor"><span className="ps-order-card-value">{sellerName(order)}</span></WorkbenchCardField>
              <WorkbenchCardField icon={Icons.Calendar} label="Entrega"><span className="ps-order-card-value">{getDeliveryLabel(order)}</span></WorkbenchCardField>
              <WorkbenchCardField icon={Icons.FileText} label="Factura"><span className="ps-order-card-value">{order.invoice_number || "Sin factura"}</span></WorkbenchCardField>
            </>
          )}
          actions={<WorkbenchCardActions onView={() => onOpen(order)}>{renderActions(order, "card")}</WorkbenchCardActions>}
        />
      ))}
    </div>
  );
}

export default function AdminOrdersModule({
  orders,
  total,
  counts,
  loading,
  error,
  filters,
  page,
  totalPages,
  profiles,
  clients,
  userId,
  actions,
  getUserName,
  onFiltersChange,
  onFiltersReset,
  onPageChange,
  onRetry,
}) {
  const [viewMode, setViewMode] = useState("cards");
  const view = VIEWS.find((item) => item.id === filters.view);
  const { view: _view, ...defaultFilters } = DEFAULT_ORDER_FILTERS;
  const filtered = Object.entries(defaultFilters).some(([name, value]) => filters[name] !== value);
  const emptyMessage = filtered ? "No hay órdenes que coincidan con los filtros." : "No hay órdenes en esta lista.";

  const sellerName = (order) => {
    const sellerId = order.seller_id || order.created_by;
    if (!sellerId) return "Sin vendedor";
    const seller = profiles.find((profile) => profile.id === sellerId);
    return seller ? getUserName(seller) : "—";
  };
  const listProps = {
    orders,
    emptyMessage,
    sellerName,
    onOpen: actions.onOpen,
    renderActions: (order, variant) => <OrderActions order={order} variant={variant} userId={userId} actions={actions} />,
  };
  const quickFilter = (name) => ({ value: filters[name], onChange: (value) => onFiltersChange({ [name]: value }), viewportBounded: true });

  return (
    <div className="pd-root ps-seller-workbench ao-root">
      <section className="pq-section pd-dashboard-orders">
        <WorkbenchFilters
          search={filters.search}
          onSearchChange={(search) => onFiltersChange({ search })}
          searchPlaceholder="Buscar por cliente, factura, descripción o ID..."
          searchLabel="Buscar órdenes"
          resultCount={error ? 0 : total}
          countLive
          showClear={filtered}
          onClear={() => onFiltersReset({ view: filters.view })}
          categories={VIEWS.map(({ id, label, icon }) => ({ id, label, icon, count: counts?.[id] ?? "—" }))}
          activeCategory={filters.view}
          onCategoryChange={(nextView) => onFiltersChange({ view: nextView })}
          countsPending={!counts && !error}
          countsFailed={Boolean(error)}
        >
          <div className="ao-quick-filters">
            <DesignerQuickFilter prefix="Estado" heading="Estado de la orden" options={STATUS_FILTERS} {...quickFilter("status")} />
            <DesignerQuickFilter prefix="Pago" heading="Estado del pago" icon={Icons.Money} options={PAYMENT_FILTERS} {...quickFilter("payment")} />
            <DesignerQuickFilter
              prefix="Cliente"
              heading="Filtrar por cliente"
              icon={Icons.Users}
              scrollable
              options={[
                { value: "all", label: "Todos los clientes", triggerLabel: "Todos" },
                { value: NO_CLIENT_FILTER_VALUE, label: "Sin cliente registrado", triggerLabel: "Sin registrar" },
                ...clients.map((client) => ({ value: client.id, label: getClientDisplayName(client) })),
              ]}
              {...quickFilter("client")}
            />
            <DesignerQuickFilter
              prefix="Responsable"
              heading="Persona asignada a la orden"
              icon={Icons.User}
              scrollable
              options={[
                { value: "all", label: "Todo el equipo", triggerLabel: "Todos" },
                ...profiles.map((profile) => ({ value: profile.id, label: getUserName(profile) })),
              ]}
              {...quickFilter("owner")}
            />
            <DesignerQuickFilter prefix="Fecha" heading="Fecha de creación" icon={Icons.Calendar} options={DATE_FILTERS} {...quickFilter("date")} />
          </div>
        </WorkbenchFilters>

        <div className={`pp-workbench-panel${viewMode === "cards" ? " pp-workbench-panel--cards" : ""}`}>
          <div className="pp-workbench-heading">
            <div>
              <span className="pp-workbench-kicker">Bandeja de trabajo</span>
              <h3>{view?.title || ATTENTION_TITLE}</h3>
            </div>
            <WorkbenchViewToggle mode={viewMode} onChange={setViewMode} />
          </div>
          <div className="pp-workbench-body">
            {error && <WorkbenchOrdersLoadError onRetry={onRetry} />}
            {!error && viewMode === "table" && <OrdersTable {...listProps} loading={loading} />}
            {!error && viewMode === "cards" && (loading ? <WorkbenchOrderCardsSkeleton count={8} /> : <OrdersCards {...listProps} />)}
            {!error && !loading && <div className="pd-card-pagination"><Pagination currentPage={page} totalPages={totalPages} onPageChange={onPageChange} /></div>}
          </div>
        </div>
      </section>
    </div>
  );
}
