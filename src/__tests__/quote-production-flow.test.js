/* global process */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PAYMENT_STATUS,
  isPaymentDeliveryEligible,
  isPaymentProductionEligible,
} from "../utils/constants";

const readProjectFile = (path) => readFileSync(join(process.cwd(), path), "utf8");
const readLatestMigration = (suffix) => {
  const dir = join(process.cwd(), "supabase", "migrations");
  const file = readdirSync(dir).filter((name) => name.endsWith(suffix)).sort().at(-1);
  return readFileSync(join(dir, file), "utf8");
};

describe("flujo de produccion en caja", () => {
  it("permite pago parcial hacia produccion y mantiene bloqueo solo para entrega", () => {
    expect(isPaymentProductionEligible(PAYMENT_STATUS.PARTIAL)).toBe(true);
    expect(isPaymentDeliveryEligible(PAYMENT_STATUS.PARTIAL)).toBe(false);
  });

  it("mantiene a Caja fuera del envio a produccion", () => {
    const quote = readProjectFile("src/pages/page-quote.jsx");
    expect(quote).not.toContain("ProductionAssignmentModal");
    expect(quote).not.toContain("send_order_to_production");
    expect(quote).not.toContain("Dar paso a producción");
    // The guidance moved from a bottom note to the next-action banner (quoteNextAction.js).
    const nextAction = readProjectFile("src/utils/quoteNextAction.js");
    expect(nextAction).toContain("Autoriza la orden para enviarla a Producción");
    expect(nextAction).toContain("Falta que el responsable operativo la envíe a Producción.");
    expect(quote).toContain("authorize_order_for_production");
  });

  it("persiste la autorización financiera y exige factura más imagen para pagos pagados", () => {
    const migration = readLatestMigration("_production_file_metadata_optional.sql");
    const authorizationSchema = readLatestMigration("_payment_authorization_production_gate.sql");

    expect(authorizationSchema).toContain("production_authorized_at timestamptz");
    expect(authorizationSchema).toContain("production_authorized_by uuid");
    expect(migration).toContain("create or replace function public.authorize_order_for_production");
    expect(migration).toContain("public.order_has_cashier_confirmable_payment");
    expect(migration).toContain("public.quote_has_uploaded_payment_receipt");
    expect(migration).toContain("v_order.payment_status not in ('pagado', 'parcial', 'credito')");
    expect(migration).toContain("v_updated.designer_id");
    expect(migration).toContain("coalesce(v_updated.seller_id, v_updated.created_by)");
    expect(migration).toContain("La orden requiere al menos un archivo activo clasificado para Producción.");
    const authorizationStart = migration.indexOf("create or replace function public.authorize_order_for_production");
    const authorization = migration.slice(authorizationStart, migration.indexOf("$$;", authorizationStart) + 3);
    expect(authorization).toContain("La orden requiere al menos un archivo activo clasificado para Producción.");
    expect(authorization).not.toMatch(/material_names|termination_name/);
    expect(authorization).toContain("production_areas");
  });

  it("invalida la autorización al archivar y exige una autorización nueva después de restaurar", () => {
    const migration = readLatestMigration("_payment_authorization_production_gate.sql");
    const lifecycleStart = migration.indexOf("create or replace function public.enforce_production_authorization_lifecycle()");
    const lifecycleEnd = migration.indexOf("create or replace function public.enforce_invoice_assignment_lifecycle()", lifecycleStart);
    const lifecycle = migration.slice(lifecycleStart, lifecycleEnd);
    const authorizationStart = migration.indexOf("create or replace function public.authorize_order_for_production(");
    const authorizationEnd = migration.indexOf("create or replace function public.can_send_order_to_production(", authorizationStart);
    const authorization = migration.slice(authorizationStart, authorizationEnd);

    for (const archiveField of [
      "is_archived",
      "is_archived_admin",
      "is_archived_designer",
      "is_archived_quote",
      "is_archived_production",
      "is_archived_delivery",
    ]) {
      expect(lifecycle).toContain(`not coalesce(old.${archiveField}, false) and coalesce(new.${archiveField}, false)`);
      expect(authorization).toContain(`coalesce(v_order.${archiveField}, false)`);
    }

    expect(lifecycle).toContain("before update of production_authorized_at, production_authorized_by, payment_status, status, operational_status,");
    expect(lifecycle).toContain("new.production_authorized_at := null;");
    expect(lifecycle).toContain("new.production_authorized_by := null;");
  });

  it("no confunde editar el pago con autorizar Producción", () => {
    const quote = readProjectFile("src/pages/page-quote.jsx");
    const authorizationStart = quote.indexOf("const isAuthorizationContextVisible =");
    const authorizationEnd = quote.indexOf("const returnedReason", authorizationStart);
    const authorization = quote.slice(authorizationStart, authorizationEnd);

    expect(authorization).not.toContain("canManagePayment");
    expect(authorization).toContain("const isPaymentEligibleForAuthorization = isPaymentProductionEligible(order?.payment_status)");
    expect(authorization).toContain("const canAuthorizeProductionBase = isAuthorizationContextVisible && isPaymentEligibleForAuthorization");
    expect(authorization).toContain("productionFilesReadyForAuthorization");
    for (const archiveField of [
      "is_archived",
      "is_archived_admin",
      "is_archived_designer",
      "is_archived_quote",
      "is_archived_production",
      "is_archived_delivery",
    ]) {
      expect(authorization).toContain(`!order?.${archiveField}`);
    }
    expect(quote).toContain("hasVerifiedPaymentReceipt(paymentModalOrder)");
  });

  it("describe solo la falta de archivo o área en las acciones de autorización", () => {
    const quote = readProjectFile("src/pages/page-quote.jsx");

    expect(quote).toContain("Agrega al menos un archivo de producción para continuar.");
    expect(quote).toContain("Completa el área de producción de cada archivo para continuar.");
    expect(quote).toContain('"Agrega al menos un archivo de producción para autorizar."');
    expect(quote).toContain('"Completa el área de producción de cada archivo para autorizar."');
    expect(quote).not.toMatch(/materiales y la terminación|Completa los datos de los archivos para autorizar Producción/);
  });

  it("muestra solo areas participantes en el modal de asignacion de produccion", () => {
    const modal = readProjectFile("src/components/orders/ProductionAssignmentModal.jsx");
    const shell = readProjectFile("src/components/ui/AssignmentModalShell.jsx");

    expect(modal).toContain("getParticipatingProductionAreaCodes");
    expect(modal).toContain("source.filter((item) => participating.includes(item.code))");
    expect(modal).toContain("hasUnclassifiedProductionFiles");
    expect(modal).toContain("Clasifica todos los archivos antes de continuar.");
    expect(modal).toContain("pq-dialog--production-assignment pq-dialog--return-designer");
    expect(modal).toContain("<AssignmentModalShell");
    expect(modal).toContain('titleId="pam-title" descriptionId="pam-description"');
    expect(shell).toContain('role="dialog" aria-modal="true"');
    expect(shell).toContain("aria-labelledby={titleId}");
    expect(shell).toContain("aria-describedby={descriptionId}");
    expect(shell).toContain('aria-label="Cerrar"');
    expect(modal).not.toContain("pq-dialog-icon production");
    expect(modal).toContain("pq-dialog-actions");
  });

  it("rehidrata archivos de produccion despues de registrar credito", () => {
    const quote = readProjectFile("src/pages/page-quote.jsx");
    const applyCreditStart = quote.indexOf("const applyCreditToOrder = async");
    const applyCreditEnd = quote.indexOf("const openCreditClientRegistration", applyCreditStart);
    const applyCredit = quote.slice(applyCreditStart, applyCreditEnd);
    expect(quote).toContain("const fetchOrderWithProductionFiles = useCallback(async (orderId) => {");
    expect(quote).toContain("QUOTE_ORDER_SELECT");
    expect(quote).toContain("const mergeOrderWithProductionFiles = (baseOrder, nextOrder) => {");
    expect(applyCredit).toContain('rpc("mark_order_as_credit"');
    expect(applyCredit).toContain("const hydratedOrder = await fetchOrderWithProductionFiles(updatedOrder.id);");
    expect(applyCredit).toContain("mergeOrderWithProductionFiles(order, hydratedOrder || updatedOrder)");
  });

  it("define el envio a produccion desde areas participantes y rechaza areas extra", () => {
    const migration = readLatestMigration("_dynamic_production_participating_areas.sql");
    const fnStart = migration.indexOf("create or replace function public.send_order_to_production");
    const fnEnd = migration.indexOf("revoke all on function public.send_order_to_production", fnStart);
    const fn = migration.slice(fnStart, fnEnd);

    expect(fn).toContain("select distinct pa.code, pa.label, pa.producer_role");
    expect(fn).toContain("from public.order_production_files opf");
    expect(fn).toContain("jsonb_object_keys(v_area_assignments)");
    expect(fn).toContain("El area % no participa en esta orden.");
    expect(fn).not.toContain("from public.production_areas\n    where is_active = true\n    order by code");
  });

  it("autoriza localmente solo la actualizacion protegida tras validar y asignar la orden", () => {
    const migration = readLatestMigration("_send_order_to_production_command_context.sql");
    const fnStart = migration.indexOf("create or replace function public.send_order_to_production");
    const fnEnd = migration.indexOf("revoke all on function public.send_order_to_production", fnStart);
    const fn = migration.slice(fnStart, fnEnd);
    const context = "perform set_config('app.neonprint_order_command', 'on', true);";
    const orderUpdate = "update public.orders";

    expect(fn).toContain(context);
    expect(fn).toContain("for update");
    expect(fn).toContain("El area % no participa en esta orden.");
    expect(fn).toContain("update public.order_production_files opf");
    expect(fn.indexOf(context)).toBeGreaterThan(fn.indexOf("update public.order_production_files opf"));
    expect(fn.indexOf(context)).toBeLessThan(fn.indexOf(orderUpdate));
    expect(fn).toContain("returning * into updated_order;");
    expect(migration).toContain("grant execute on function public.send_order_to_production(uuid, jsonb) to authenticated;");
  });

  it("limpia solo asignaciones activas sin archivos y no notifica roles genericos de produccion", () => {
    const migration = readLatestMigration("_dynamic_production_participating_areas.sql");
    const normalizedMigration = migration.replace(/\s+/g, " ").toLowerCase();

    expect(normalizedMigration).toContain("o.status in ('in_production', 'in_termination')");
    expect(normalizedMigration).toContain("not exists ( select 1 from public.order_production_files opf where opf.order_id = opa.order_id and opf.production_area_code = opa.production_area_code )");
    expect(migration).toContain("public.handle_order_change_notification()");
    expect(migration).toContain("Could not remove generic printer recipients");
  });

  it("mantiene visibles las acciones correctas en las tarjetas de caja", () => {
    const quote = readProjectFile("src/pages/page-quote.jsx");
    // ADR 0008 stage 4: the Caja card actions are the shared WorkbenchCardActions ("Ver orden" first, then the Caja
    // buttons passed as children).
    const cardStart = quote.indexOf('<WorkbenchCardActions section="pq" onView={() => handleViewOrder(order)}>');
    const cardEnd = quote.indexOf("</WorkbenchCardActions>", cardStart);
    const cardActions = quote.slice(cardStart, cardEnd);
    const sharedActions = readProjectFile("src/components/workbench/WorkbenchCard.jsx");

    expect(cardStart).toBeGreaterThan(-1);
    expect(sharedActions).toContain('{section === "pq" ? "Ver orden" : <span className="ps-order-card-view-label">Ver orden</span>}');
    expect(cardActions).toContain("handleViewOrder(order)");
    expect(cardActions).toContain("canArchiveQuoteOrder(order, user?.id)");
    expect(cardActions).toContain("setArchivingOrder(order)");
    expect(cardActions).toContain("Archivar");
    expect(quote).toContain('<StatusBadge status={order.status} className="pq-badge" order={order} />');
    expect(quote).toContain('<td className="td-pad"><StatusBadge status={order.status} className="pq-badge" /></td>');
    // ADR 0008 stage 4: the Caja card is the shared OrderWorkbenchCard, which renders the bordered acm-badge status
    // (without the overdue pill) in the base card's status slot.
    expect(quote).toMatch(/<OrderWorkbenchCard\s+key=\{order\.id\}\s+as="article"\s+order=\{order\}/);
    expect(readProjectFile("src/components/workbench/OrderWorkbenchCard.jsx")).toContain('status={<StatusBadge status={order?.status} className="acm-badge" bordered labelOverride={statusLabel} />}');
    expect(readProjectFile("src/components/workbench/WorkbenchCard.jsx")).toContain('<div className="ps-order-card-header-item ps-order-card-status-item">');
    expect(quote).toContain('<PaymentBadge status={order.payment_status} labelOverride={CASHIER_PAYMENT_LABEL_OVERRIDES[order.payment_status]} className="acm-badge" bordered showDot={false} />');
  });

  it("elimina el circulo decorativo de las metricas de caja sin quitar sus iconos", () => {
    const quote = readProjectFile("src/pages/page-quote.jsx");
    // ADR 0008: Caja renders the shared WorkbenchMetricCard with section="pq" (adds pq-metric-icon) and its own
    // accents, which have no glow color: the glow keeps the icon background, as before.
    const shared = readProjectFile("src/components/workbench/WorkbenchPrimitives.jsx");
    const metricCard = shared.slice(shared.indexOf("export function WorkbenchMetricCard"), shared.indexOf("export function WorkbenchSkeletonLine"));

    expect(quote).not.toContain("pq-metric-glow");
    expect(quote).toContain('<WorkbenchMetricCard section="pq" accents={QUOTE_METRIC_ACCENTS}');
    expect(metricCard).toContain('withSection("metric-icon")');
    expect(metricCard).toContain("acc.glow || acc.bg");
    const accents = quote.slice(quote.indexOf("const QUOTE_METRIC_ACCENTS = ["), quote.indexOf("];", quote.indexOf("const QUOTE_METRIC_ACCENTS = [")));
    expect(accents).not.toContain("glow");
  });
});
