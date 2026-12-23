// Órdenes of the admin: the shared order workbench (Ventas/Diseño) over every order of the system. The page owns the
// data and the actions; this module only shows them.
import { useState } from "react";
import AdminOrderActions from "../orders/AdminOrderActions";
import { DesignerQuickFilter } from "../orders/DesignerOrderTypeFilter";
import { PaymentBadge, StatusBadge } from "../ui/Badge";
import OrderWorkbenchCard, { WorkbenchCardActions, WorkbenchCardField } from "../workbench/OrderWorkbenchCard";
import WorkbenchDataTable, { WorkbenchNameCell } from "../workbench/WorkbenchDataTable";
import WorkbenchListSection from "../workbench/WorkbenchListSection";
import WorkbenchViewToggle from "../workbench/WorkbenchViewToggle";
import { WorkbenchOrderCardsSkeleton, WorkbenchOrdersLoadError } from "../workbench/WorkbenchPrimitives";
import { DEFAULT_ORDER_FILTERS } from "../../hooks/useAdminOrderFilters";
import { ARCHIVE_MODULES, canArchiveOrder } from "../../utils/archive";
import { NO_CLIENT_FILTER_VALUE, getClientDisplayName } from "../../utils/clients";
import { PAYMENT_COLORS, PAYMENT_STATUS, STATUS_OPTIONS, getOrderStatusConfig, toDisplayDate } from "../../utils/constants";
import { Icons } from "../../utils/icons";
import { describeOrderAttention, getAttentionLabel } from "../../utils/orderAttention";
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
        onManage={actions.onManage}
        onAuthorizeProduction={actions.onAuthorizeProduction}
        onProduction={actions.onProduction}
        authorizing={actions.loading}
        busy={actions.busy}
      />
      {archivable && (
        <button type="button" className={buttonClass} title="Archivar orden" aria-label="Archivar orden" onClick={(event) => { event.stopPropagation(); actions.onArchive(order); }}>
          <Icons.Archive />
        </button>
      )}
    </>
  );
}

const getTableColumns = (sellerName) => [
  {
    id: "client",
    header: "Cliente",
    className: "td-name",
    render: (order) => <WorkbenchNameCell name={getClientName(order)} detail={`#${order.id.slice(0, 8).toUpperCase()}${order.invoice_number ? ` · Factura ${order.invoice_number}` : ""}`} />,
  },
  { id: "status", header: "Estado", render: (order) => <div className="wb-table__badges"><StatusBadge status={order.status} className="ps-badge" showDot={false} bordered /><OrderAlerts order={order} /></div> },
  { id: "payment", header: "Pago", hideBelow: "phone", render: (order) => <PaymentBadge status={order.payment_status} className="ps-badge" bordered labelOverride={PAYMENT_LABELS[order.payment_status]} /> },
  { id: "seller", header: "Vendedor", hideBelow: "laptop", render: sellerName },
  { id: "delivery", header: "Entrega", className: "td-date", hideBelow: "phone", render: getDeliveryLabel },
];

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
  const renderActions = (order, variant) => <OrderActions order={order} variant={variant} userId={userId} actions={actions} />;
  const quickFilter = (name) => ({ value: filters[name], onChange: (value) => onFiltersChange({ [name]: value }), viewportBounded: true });

  return (
    <WorkbenchListSection
      className="ao-root"
      kicker="Bandeja de trabajo"
      title={view?.title || ATTENTION_TITLE}
      action={<WorkbenchViewToggle mode={viewMode} onChange={setViewMode} />}
      cards={viewMode === "cards"}
      pagination={!error && !loading ? { currentPage: page, totalPages, onPageChange } : null}
      filters={{
        search: filters.search,
        onSearchChange: (search) => onFiltersChange({ search }),
        searchPlaceholder: "Buscar por cliente, factura, descripción o ID...",
        searchLabel: "Buscar órdenes",
        resultCount: error ? 0 : total,
        showClear: filtered,
        onClear: () => onFiltersReset({ view: filters.view }),
        categories: VIEWS.map(({ id, label, icon }) => ({ id, label, icon, count: counts?.[id] ?? "—" })),
        activeCategory: filters.view,
        onCategoryChange: (nextView) => onFiltersChange({ view: nextView }),
        countsPending: !counts && !error,
        countsFailed: Boolean(error),
      }}
      quickFilters={(
        <>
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
        </>
      )}
    >
      {viewMode === "table" && (
        <WorkbenchDataTable
          className="ao-table"
          columns={getTableColumns(sellerName)}
          rows={orders}
          getRowLabel={(order) => `Ver detalles de la orden ${order.id.slice(0, 8)} de ${getClientName(order)}`}
          onOpenRow={actions.onOpen}
          renderActions={(order) => (
            <>
              <button type="button" className="table-action-btn view" onClick={() => actions.onOpen(order)} title="Ver detalles" aria-label="Ver detalles"><Icons.Eye /></button>
              {renderActions(order, "table")}
            </>
          )}
          loading={loading}
          loadingLabel="Cargando órdenes..."
          error={error && "No se pudieron cargar las órdenes."}
          onRetry={onRetry}
          emptyMessage={emptyMessage}
        />
      )}
      {viewMode === "cards" && error && <WorkbenchOrdersLoadError onRetry={onRetry} />}
      {viewMode === "cards" && !error && loading && <WorkbenchOrderCardsSkeleton count={8} />}
      {viewMode === "cards" && !error && !loading && (
        <OrdersCards orders={orders} emptyMessage={emptyMessage} sellerName={sellerName} onOpen={actions.onOpen} renderActions={renderActions} />
      )}
    </WorkbenchListSection>
  );
}
