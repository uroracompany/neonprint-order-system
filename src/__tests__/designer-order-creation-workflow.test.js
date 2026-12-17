import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  resolve("supabase/migrations/20261012150608_designer_order_creation_workflow.sql"),
  "utf8",
);
const authoritativeDateMigrationNames = readdirSync(resolve("supabase/migrations"))
  .filter((name) => name.endsWith("_designer_authoritative_delivery_date.sql"));
const authoritativeDateMigration = authoritativeDateMigrationNames.length === 1
  ? readFileSync(resolve("supabase/migrations", authoritativeDateMigrationNames[0]), "utf8")
  : "";
const createModal = readFileSync(resolve("src/components/orders/CreateOrderModal.jsx"), "utf8");
const designerPage = readFileSync(resolve("src/pages/page-designer.jsx"), "utf8");
const createModalStyles = readFileSync(resolve("src/css-components/page-seller.css"), "utf8");

describe("designer order creation workflow", () => {
  it("serves the Asuncion business date only to active designer profiles", () => {
    expect(authoritativeDateMigrationNames).toHaveLength(1);
    expect(authoritativeDateMigration).toContain("designer_get_business_date");
    expect(authoritativeDateMigration).toContain("auth.uid()");
    expect(authoritativeDateMigration).toContain("v_role is distinct from 'designer'");
    expect(authoritativeDateMigration).toContain("coalesce(p.employment_status, true)");
    expect(authoritativeDateMigration).toContain("p.deleted_at is null");
    expect(authoritativeDateMigration).toContain("pg_catalog.now() at time zone 'America/Asuncion'");
    expect(authoritativeDateMigration).toContain("revoke all on function public.designer_get_business_date() from public, anon, authenticated, service_role");
    expect(authoritativeDateMigration).toContain("grant execute on function public.designer_get_business_date() to authenticated");
    expect(authoritativeDateMigration).not.toContain("user_metadata");
  });

  it("rejects only past dates in the designer wrapper and keeps indefinite dates and seller creation", () => {
    expect(authoritativeDateMigration).toContain("v_delivery_date < (pg_catalog.now() at time zone 'America/Asuncion')::date");
    expect(authoritativeDateMigration).toContain("v_delivery_date_text is not null and v_delivery_date_text <> ''");
    expect(authoritativeDateMigration).toContain("designer_create_order_with_file_specifications");
    expect(authoritativeDateMigration).not.toMatch(/create or replace function public\.create_seller_order/);
    expect(authoritativeDateMigration).not.toMatch(/create or replace function private\.create_order_with_assets_as_actor/);
  });

  it("derives designer ownership, status, payment and cashier invoicing in SQL", () => {
    expect(migration).toContain("p_creation_mode text default 'seller'");
    expect(migration).toContain("p_creation_mode = 'designer' and v_role <> 'designer'");
    expect(migration).toContain("p_order->>'order_design_type' not in ('INTERNAL_DESING', 'EXTERNAL_DESING')");
    expect(migration).toContain("Las órdenes de Diseño Externo requieren al menos un archivo.");
    expect(migration).toContain("v_status := case when p_creation_mode = 'designer' then 'in_Design' else 'Pending' end");
    expect(migration).toContain("when p_creation_mode = 'designer' then 'cashier'");
    expect(migration).toContain("v_designer_id := case when p_creation_mode = 'designer' then v_actor else null end");
    expect(migration).toContain("'Pending_Payment'");
    expect(migration).toContain("designer_create_order_with_file_specifications");
  });

  it("keeps the creation command idempotent and protects asset reservations", () => {
    expect(migration).toContain("ORDER_IDEMPOTENCY_CONFLICT");
    expect(migration).toContain("ORDER_CREATION_IN_PROGRESS");
    expect(migration).toContain("on conflict (actor_id, idempotency_key) do nothing");
    expect(migration).toContain("status = 'reserved'");
    expect(migration).toContain("set status = 'bound', bound_at = now()");
    expect(migration).toContain("revoke all on function private.create_order_with_assets_as_actor");
    expect(migration).toContain("revoke usage on schema private from public, anon, authenticated");
    expect(migration).toContain("public.designer_create_order_with_file_specifications(uuid, jsonb, jsonb, jsonb)");
  });

  it("allows only designer-created external orders through the designer production branch", () => {
    expect(migration).toContain("v_order.order_design_type = 'INTERNAL_DESING'");
    expect(migration).toContain("v_order.order_design_type = 'EXTERNAL_DESING' and v_order.created_by = v_actor");
    expect(migration).toContain("v_order.designer_id = v_actor");
    expect(migration).toContain("v_order.production_authorized_at is null");
  });

  it("connects the shared modal and designer page without changing Sales defaults", () => {
    expect(createModal).toContain('creationMode = "seller"');
    expect(createModal).toContain('creationMode === "designer" || cashierInvoiceOnly ? "cashier" : "seller"');
    expect(createModal).toContain('"designer_create_order_with_voucher"');
    expect(createModal).toContain('creationMode === "designer" ? ORDER_STATUS.IN_DESIGN : ORDER_STATUS.PENDING');
    expect(createModal).toContain('design_type: creationMode === "designer" || internalDesignOnly ? "INTERNAL_DESING" : ""');
    // Owner decision 2026-12-16: Sales only creates internal-design orders and does not see the design-type choice.
    expect(createModal).toContain("showDesignType={!isDesignerCreate && !internalDesignOnly}");
    expect(createModal).toContain('designerVoucher={isDesignerCreate ? (');
    expect(createModal).toContain('showReferenceImages={!isDesignerCreate && !salesMinimalCreate}');
    expect(createModalStyles).toContain(".ps-create-order-modal.pd-create-order-modal");
    expect(createModalStyles).not.toContain("min-height: min(700px, calc(100dvh - 40px))");
    expect(designerPage).toContain('creationMode="designer"');
    // Stage 1A: the "Nueva orden" button is rendered by the shared top bar, wired by the page.
    expect(readFileSync(resolve("src/components/workbench/WorkbenchTopbar.jsx"), "utf8")).toContain('aria-label="Nueva orden"');
    expect(designerPage).toContain("onNewOrder={() => setShowCreate(true)}");
    expect(designerPage).toContain("<WorkbenchCreateTile onCreate={() => setShowCreate(true)} />");
    expect(designerPage).toContain('onAddNewClient={(name) => openNewClientModal(name)}');
  });

  it("extends client insertion only to active designer profiles through the existing policy", () => {
    expect(migration).toContain("drop policy if exists clients_insert_non_admin on public.clients");
    expect(migration).toContain("current_profile_role() in ('seller', 'quote', 'designer')");
  });
});
