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

  it("muestra solo areas participantes en el modal de asignacion de produccion", () => {
    const modal = readProjectFile("src/components/orders/ProductionAssignmentModal.jsx");

    expect(modal).toContain("getParticipatingProductionAreaCodes");
    expect(modal).toContain("source.filter((item) => participating.includes(item.code))");
    expect(modal).toContain("hasUnclassifiedProductionFiles");
    expect(modal).toContain("Clasifica todos los archivos antes de continuar.");
    expect(modal).toContain("<BoardWindow");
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
});
