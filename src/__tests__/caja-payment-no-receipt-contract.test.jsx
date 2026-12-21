import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import process from "node:process";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import PaymentFormModal from "../components/ui/PaymentFormModal";

vi.mock("../utils/uploadOrderAsset", () => ({
  createSignedOrderAssetUrlFromStoredUrl: vi.fn().mockResolvedValue("https://signed.example/receipt.png"),
}));

import { createSignedOrderAssetUrlFromStoredUrl } from "../utils/uploadOrderAsset";

vi.mock("../utils/receiptValidation", () => ({
  PAYMENT_RECEIPT_HINT: "PNG, JPG/JPEG, WebP o GIF. Max. 10 MB",
  validateReceiptFile: vi.fn().mockResolvedValue({ isValid: true, previewAvailable: true }),
}));

const order = {
  id: "00000000-0000-0000-0000-000000000001",
  client_name: "Cliente de prueba",
  invoice_number: "FAC-001",
  payment_status: "Pending_Payment",
  invoice_assignment_mode: "cashier",
  status: "in_Quote",
  updated_at: "2026-12-07T10:00:00.000Z",
};

const read = (path) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("Caja payment without receipt", () => {
  it("saves a new invoice and paid status together without requiring a receipt", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn().mockResolvedValue({ ok: true });
    const onAssignInvoiceCode = vi.fn().mockResolvedValue({ ok: true });
    render(<PaymentFormModal open showReceipt={false} order={{ ...order, invoice_number: "", invoice_payment: "stored-receipt-key" }} onClose={vi.fn()} onConfirm={onConfirm} onAssignInvoiceCode={onAssignInvoiceCode} canAssignInvoiceCode />);

    expect(screen.getByLabelText("Código de facturación")).toHaveValue("");
    expect(screen.getByRole("combobox")).toBeInTheDocument();
    expect(screen.queryByText(/comprobante/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/comprobante/i)).not.toBeInTheDocument();
    expect(document.querySelector(".pfm-receipt-section")).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /comprobante/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/teléfono/i)).not.toBeInTheDocument();
    await waitFor(() => expect(createSignedOrderAssetUrlFromStoredUrl).not.toHaveBeenCalled());

    await user.type(screen.getByLabelText("Código de facturación"), "FAC-001");
    await user.selectOptions(screen.getByRole("combobox"), "pagado");
    expect(screen.queryByRole("button", { name: "Guardar código" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(onAssignInvoiceCode).not.toHaveBeenCalled();
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({
      invoiceNumber: "FAC-001",
      paymentStatus: "pagado",
      receiptFile: null,
    }));
  });

  it("keeps the nested payment overlay above the order drawer regardless of CSS load order", () => {
    const css = read("src/components/ui/PaymentFormModal.css");
    expect(css).toMatch(/\.ps-modal-overlay\.pfm-file-details-overlay\.pfm-nested-overlay\s*\{\s*z-index:\s*1400;/);
    const drawerZ = Number(/\.pq-overlay\s*\{[^}]*z-index:\s*(\d+)/.exec(read("src/css-components/page-quote.css"))[1]);
    expect(drawerZ).toBeLessThan(1400);
  });

  it("uses a Caja-only atomic payment RPC from the page", () => {
    const page = read("src/pages/page-quote.jsx");
    expect(page).toContain('supabase.rpc("quote_save_cashier_payment"');
    expect(page).toContain('supabase.rpc("quote_assign_invoice_code"');
    expect(page).toContain("p_expected_updated_at: order.updated_at");
    expect(page).toContain("showReceipt={false}");
    const paidBranchStart = page.indexOf("if (!paymentData.isPaymentCorrection && paymentData.paymentStatus === PAYMENT_STATUS.PAID)");
    const paidBranchEnd = page.indexOf("if (!paymentData.isPaymentCorrection) {", paidBranchStart);
    const paidBranch = page.slice(paidBranchStart, paidBranchEnd);
    expect(paidBranch).toContain("handleSaveCashierPayment(paymentModalOrder, paymentData)");
    expect(paidBranch).not.toContain("handleConfirmPayment(");
    const saveHandler = page.slice(page.indexOf("const handleSaveCashierPayment"), page.indexOf("const handleConfirmPayment ="));
    expect(saveHandler).not.toContain("quote_set_order_payment");
    expect(saveHandler).toContain("p_invoice_number: normalizedInvoiceNumber");
    expect(saveHandler).toContain("p_payment_status: paymentStatus");
    expect(saveHandler).toContain("p_expected_updated_at: workingOrder.updated_at");
    expect(saveHandler).toContain("handleAssignInvoiceCode(order, normalizedInvoiceNumber, { syncPaymentModal: false })");
    expect(page).toContain("paymentData.invoiceOnly");
    expect(page).toContain("paymentData.paymentStatus === PAYMENT_STATUS.PAID");
    expect(page).toMatch(/paymentData[\s\S]{0,100}?order:\s*paymentModalOrder/);
  });

  it("distinguishes failed receivable fetches and always clears payment and settlement loading", () => {
    const page = read("src/pages/page-quote.jsx");
    expect(page).toContain("accountsReceivableError");
    expect(page).toContain("No se pudieron cargar las cuentas por cobrar");
    expect(page).toMatch(/handleSaveCashierPayment[\s\S]*?try\s*\{[\s\S]*?finally\s*\{\s*setPaymentSaving\(false\)/);
    expect(page).toMatch(/handleConfirmCreditSettlement[\s\S]*?finally\s*\{\s*creditSettlementLock\.current = false;\s*setCreditSettlementLoading\(false\)/);
  });

  it("prevents a nested credit control from also activating its row", () => {
    const page = read("src/pages/page-quote.jsx");
    expect(page).toContain("event.target !== event.currentTarget");
    expect(page).toContain("event.stopPropagation()" );
  });

  it("adds an accessible Production authorization action to the Caja order card", () => {
    const page = read("src/pages/page-quote.jsx");
    // ADR 0008 stage 4: the Caja card actions are the shared WorkbenchCardActions with the Caja buttons as children.
    const cardStart = page.indexOf('<WorkbenchCardActions section="pq" onView={() => handleViewOrder(order)}>');
    expect(cardStart).toBeGreaterThan(-1);
    const cardActions = page.slice(cardStart, page.indexOf("</WorkbenchCardActions>", cardStart));
    expect(cardActions).toContain("handleAuthorizeProduction(order)");
    expect(cardActions).toContain('aria-label="Autorizar para Producción"');
  });

  it("keeps the no-receipt proof bound to the Caja RPC and exact order version", () => {
    const migrations = readdirSync(resolve(process.cwd(), "supabase/migrations"));
    const migrationName = migrations.find((name) => name.endsWith("_quote_cashier_payment_without_receipt.sql"));
    expect(migrationName).toBeTruthy();
    const migration = read(`supabase/migrations/${migrationName}`);

    expect(migration).toContain("create or replace function public.quote_save_cashier_payment(");
    expect(migration).toContain("create or replace function public.quote_resolve_production_partial_payment_cashier(");
    expect(migration).toContain("cashier_paid_without_receipt");
    expect(migration).toMatch(/revoke\s+insert\s*,\s*update\s*,\s*delete\s+on\s+public\.order_events\s+from\s+anon\s*,\s*authenticated/i);
    expect(migration).toContain("p_payment_version");
    expect(migration).toContain("'payment_version', extract(epoch from v_payment_version)");
    expect(migration).toContain("e.changes->'payment_version' = pg_catalog.to_jsonb(extract(epoch from p_payment_version))");
    expect(migration).not.toContain("v_payment_version::text");
    expect(migration).toContain("quote_has_uploaded_payment_receipt");
    expect(migration).not.toMatch(/semi_admin_register_order_payment[\s\S]{0,300}?cashier_paid_without_receipt/i);
  });

  it("records a version-bound audit event in the latest Caja RPC without widening its guards", () => {
    const migrationPath = "supabase/migrations/20261210152715_quote_cashier_payment_without_receipt_reaudit.sql";
    const migration = read(migrationPath);
    const rpcStart = migration.indexOf("create or replace function public.quote_save_cashier_payment(");
    const rpcEnd = migration.indexOf("revoke all on function public.quote_save_cashier_payment(", rpcStart);
    expect(rpcStart).toBeGreaterThan(-1);
    expect(rpcEnd).toBeGreaterThan(rpcStart);
    const rpc = migration.slice(rpcStart, rpcEnd);

    expect(rpc).toContain("security definer");
    expect(rpc).toContain("set search_path = ''");
    expect(rpc).toContain("v_role not in ('quote', 'admin')");
    expect(rpc).toContain("for update");
    expect(rpc).toContain("v_order.updated_at is distinct from p_expected_updated_at");
    expect(rpc).toContain("v_order.quote_id is distinct from v_actor");
    expect(rpc).toContain("v_order.status <> 'in_Quote'");
    expect(rpc).toContain("v_order.operational_status = 'blocked'");
    expect(rpc).toContain("p_payment_status not in ('parcial', 'pagado', 'credito')");
    expect(rpc).toContain("p_invoice_number");
    expect(rpc).toContain("p_payment_status = 'credito' and v_order.client_id is null");
    expect(rpc).toContain("public.quote_has_uploaded_payment_receipt(p_order_id, v_order.invoice_payment)");
    expect(rpc).toContain("'cashier_paid_without_receipt'");
    expect(rpc).toContain("'source', 'quote_save_cashier_payment'");
    expect(rpc).toContain("'payment_version', extract(epoch from v_payment_version)");
    expect(rpc).toContain("updated_at = v_payment_version");
    expect(rpc).toContain("invoice_payment = case when p_payment_status = 'pagado' then v_invoice_payment else null end");
    expect(rpc).not.toContain("raise exception 'Para confirmar el pago debes adjuntar un comprobante verificado.'");
    expect(rpc.indexOf("insert into public.order_events(order_id, actor_id, event_type, new_payment_status, changes)")).toBeLessThan(
      rpc.indexOf("update public.orders o set"),
    );

    expect(migration).toMatch(/revoke all on function public\.quote_save_cashier_payment\(uuid, text, text, timestamptz\)\s+from public, anon, authenticated/i);
    expect(migration).toMatch(/grant execute on function public\.quote_save_cashier_payment\(uuid, text, text, timestamptz\)\s+to authenticated/i);

    const productionMigration = read("supabase/migrations/20261208160000_caja_credit_no_receipt_audit.sql");
    expect(productionMigration).toContain("public.order_has_cashier_confirmable_payment");
    expect(productionMigration).toContain("e.event_type = 'cashier_paid_without_receipt'");
    expect(productionMigration).toContain("e.changes->'payment_version' = pg_catalog.to_jsonb(extract(epoch from p_payment_version))");
  });

  it("uses the new atomic invoice plus paid migration with a transaction-bound guard proof", () => {
    const migrations = readdirSync(resolve(process.cwd(), "supabase/migrations"));
    const migrationName = migrations.find((name) => name.endsWith("_quote_cashier_payment_invoice_and_paid_atomic.sql"));
    expect(migrationName).toBeTruthy();
    if (!migrationName) return;

    const migration = read(`supabase/migrations/${migrationName}`);
    const guardStart = migration.indexOf("create or replace function public.guard_cashier_invoice_code_pending()");
    const guardEnd = migration.indexOf("revoke all on function public.guard_cashier_invoice_code_pending()", guardStart);
    const rpcStart = migration.indexOf("create or replace function public.quote_save_cashier_payment(");
    const rpcEnd = migration.indexOf("revoke all on function public.quote_save_cashier_payment(", rpcStart);
    expect(guardStart).toBeGreaterThan(-1);
    expect(guardEnd).toBeGreaterThan(guardStart);
    expect(rpcStart).toBeGreaterThan(-1);
    expect(rpcEnd).toBeGreaterThan(rpcStart);
    const guard = migration.slice(guardStart, guardEnd);
    const rpc = migration.slice(rpcStart, rpcEnd);

    expect(guard).toContain("app.neonprint_order_command");
    expect(guard).toContain("event_type = 'payment_confirmed'");
    expect(guard).toContain("event_type = 'invoice_code_assigned'");
    expect(guard).toContain("e.actor_id = v_actor");
    expect(guard).toContain("e.changes->>'source' = 'quote_save_cashier_payment'");
    expect(guard).toContain("e.changes->>'invoice_number' = new.invoice_number");
    expect(guard).toContain("payment_transaction_id");
    expect(guard).toContain("txid_current()");
    expect(guard).toContain("payment_version");
    expect(migration).toMatch(/revoke\s+insert\s*,\s*update\s*,\s*delete\s+on\s+public\.order_events\s+from\s+anon\s*,\s*authenticated/i);

    expect(rpc).toContain("security definer");
    expect(rpc).toContain("set search_path = ''");
    expect(rpc).toContain("v_role not in ('quote', 'admin')");
    expect(rpc).toContain("for update");
    expect(rpc).toContain("v_order.updated_at is distinct from p_expected_updated_at");
    expect(rpc).toContain("v_order.quote_id is distinct from v_actor");
    expect(rpc).toContain("v_order.status <> 'in_Quote'");
    expect(rpc).toContain("v_order.operational_status = 'blocked'");
    expect(rpc).toContain("v_invoice_changed := v_invoice_number is distinct from v_existing_invoice_number");
    expect(rpc).toContain("v_order.payment_status is distinct from 'Pending_Payment'");
    expect(rpc).toContain("v_invoice_number := nullif(btrim(coalesce(p_invoice_number, '')), '')");
    expect(rpc).toContain("p_payment_status = 'pagado'");
    expect(rpc).toContain("order_requires_invoice_code(v_order.invoice_assignment_mode)");
    expect(rpc).toContain("p_payment_status in ('parcial', 'credito') and v_invoice_changed");
    expect(rpc).toContain("p_payment_status = 'credito' and v_order.client_id is null");
    expect(rpc).toContain("invoice_number = case when v_invoice_changed then v_invoice_number else o.invoice_number end");
    expect(rpc).toContain("'source', 'quote_save_cashier_payment'");
    expect(rpc).toContain("'payment_transaction_id', pg_catalog.txid_current()");
    expect(rpc).toContain("'payment_version', extract(epoch from v_payment_version)");
    expect(rpc.indexOf("insert into public.order_events(order_id, actor_id, event_type, changes)"))
      .toBeLessThan(rpc.indexOf("update public.orders o set"));
    expect(migration).toMatch(/revoke all on function public\.quote_save_cashier_payment\(uuid, text, text, timestamptz\)\s+from public, anon, authenticated/i);
    expect(migration).toMatch(/grant execute on function public\.quote_save_cashier_payment\(uuid, text, text, timestamptz\)\s+to authenticated/i);
  });
});
