import { describe, expect, it } from "vitest";
import {
  canCancelOrder, canSellerArchiveOrder, canSellerEditOrder, canSellerRouteExternalOrderToProduction,
  canSellerSendExternalOrderToQuote, canSellerSendInternalOrderToDesign,
} from "../utils/sellerOrderRules";
import { getSellerPage, presentSellerOrder } from "../utils/sellerOrderView";

const now = new Date("2026-12-24T15:00:00.000Z");
const seller = { actorId: "seller-1", isSemiAdmin: false };
const semiAdmin = { actorId: "semi-1", isSemiAdmin: true };
const internal = {
  id: "9f3a21b0-1111-4111-8111-111111111111",
  client_name: "Cliente de prueba",
  client_contact: "809-555-0100",
  seller_id: "seller-1",
  created_by: "seller-1",
  status: "Pending",
  payment_status: "Pending_Payment",
  order_design_type: "INTERNAL_DESING",
  tracking_token: "token",
  created_at: "2026-12-24T12:00:00.000Z",
};
const external = { ...internal, order_design_type: "EXTERNAL_DESING" };
const authorized = {
  ...external, status: "in_Quote", payment_status: "pagado", production_authorized_at: "2026-12-24", production_authorized_by: "caja-1",
};
const present = (order, options = {}) => presentSellerOrder(order, { actor: seller, now, ...options });
const menuOf = (view) => view.menu.map((action) => action.key);

describe("what Sales may do with an order", () => {
  it.each([
    ["Diseño", canSellerSendInternalOrderToDesign, internal, external],
    ["Caja", canSellerSendExternalOrderToQuote, external, internal],
    ["Producción", canSellerRouteExternalOrderToProduction, authorized, { ...authorized, order_design_type: "INTERNAL_DESING" }],
  ])("sends to %s only its own open order, of the right design type", (_name, rule, order, otherType) => {
    expect(rule(order, seller)).toBe(true);
    expect(rule({ ...order, seller_id: "x" }, seller)).toBe(true);
    expect(rule(otherType, seller)).toBe(false);
    expect(rule({ ...order, seller_id: "x", created_by: "x" }, seller)).toBe(false);
    expect(rule({ ...order, is_archived: true }, seller)).toBe(false);
    expect(rule({ ...order, operational_status: "blocked" }, seller)).toBe(false);
    expect(rule({ ...order, status: "in_Production" }, seller)).toBe(false);
    expect(rule(order, { ...seller, isSemiAdmin: true })).toBe(false);
    expect(rule({ ...order, seller_id: null, created_by: undefined }, { actorId: undefined })).toBe(false);
    expect(rule(null, seller)).toBe(false);
  });

  it("asks for an eligible payment and Caja's authorization before Production", () => {
    expect(canSellerRouteExternalOrderToProduction({ ...authorized, payment_status: "Pending_Payment" }, seller)).toBe(false);
    expect(canSellerRouteExternalOrderToProduction({ ...authorized, production_authorized_at: null }, seller)).toBe(false);
    expect(canSellerRouteExternalOrderToProduction({ ...authorized, production_authorized_by: null }, seller)).toBe(false);
  });

  it("edits neither in Caja nor once closed; a Semi-Admin only before sending", () => {
    const editable = (status, isSemiAdmin) => canSellerEditOrder({ ...internal, status }, isSemiAdmin);
    expect(["Pending", "in_Design", "in_Production"].map((status) => editable(status))).toEqual([true, true, true]);
    expect(["in_Quote", "in_Delivered", "Cancelled"].map((status) => editable(status))).toEqual([false, false, false]);
    expect(["Pending", "in_Design"].map((status) => editable(status, true))).toEqual([true, false]);
    expect(canSellerEditOrder({ ...internal, is_archived: true })).toBe(false);
  });

  it("cancels only without a payment; a Semi-Admin only before Production", () => {
    expect(canCancelOrder(internal, seller)).toBe(true);
    for (const payment_status of ["pagado", "parcial", "credito"]) expect(canCancelOrder({ ...internal, payment_status }, seller)).toBe(false);
    expect(canCancelOrder({ ...internal, status: "Cancelled" }, seller)).toBe(false);
    expect(canCancelOrder({ ...internal, is_archived: true }, seller)).toBe(false);
    expect(canCancelOrder(internal, semiAdmin)).toBe(true);
    expect(canCancelOrder({ ...internal, status: "in_Production" }, semiAdmin)).toBe(false);
    expect(canCancelOrder({ ...internal, payment_status: "pagado" }, semiAdmin)).toBe(false);
  });

  it("archives closed orders; a Semi-Admin only its own", () => {
    const delivered = { ...internal, status: "in_Delivered", payment_status: "pagado" };
    expect(canSellerArchiveOrder(delivered, seller)).toBe(true);
    expect(canSellerArchiveOrder(internal, seller)).toBe(false);
    expect(canSellerArchiveOrder({ ...delivered, payment_status: "parcial" }, seller)).toBe(false);
    expect(canSellerArchiveOrder(delivered, semiAdmin)).toBe(false);
    expect(canSellerArchiveOrder({ ...delivered, seller_id: "semi-1" }, semiAdmin)).toBe(true);
  });
});

describe("an order as the Sales list shows it", () => {
  it("offers the next step of each design type", () => {
    expect(present(internal).primary).toEqual({ key: "send_to_designer", label: "Enviar a Diseño" });
    expect(present(external).primary).toEqual({ key: "send_to_quote", label: "Enviar a Caja" });
    expect(present(authorized).primary).toEqual({ key: "route_production", label: "Enviar a Producción" });
    expect(present(internal).notice).toBe("Falta enviarla a Diseño");
    expect(present(external).notice).toBe("Falta enviarla a Caja");
  });

  it("keeps the button, off and with its reason, when there is nothing to send", () => {
    expect(present({ ...internal, status: "in_Production" }).primary).toEqual({
      key: null, label: "Enviar a Diseño", disabled: true, reason: "Esta orden ya se envió a Diseño",
    });
    expect(present({ ...authorized, production_authorized_at: null }).primary).toMatchObject({
      disabled: true, label: "Enviar a Producción", reason: "Caja todavía no autoriza Producción",
    });
    expect(present({ ...internal, operational_status: "blocked" }).primary.reason).toBe("Esta orden está bloqueada");
    expect(present({ ...internal, status: "Cancelled" }).primary.reason).toBe("Esta orden está cancelada");
  });

  it("shows why an order came back, in red, and lets the seller send it again", () => {
    const view = present({ ...internal, return_reason: " Falta la medida " });
    expect(view).toMatchObject({ title: "Devuelta", tone: "returned", stage: "sales", returned: true, notice: "Falta la medida" });
    expect(view.primary).toEqual({ key: "send_to_designer", label: "Enviar otra vez" });
    expect(view.rowAction).toEqual({ key: "view", label: "Ver qué falta" });
  });

  it("names the designer who has the order", () => {
    expect(present({ ...internal, status: "in_Design", designer_profile: { name: "Rosa Peña" } }).notice).toBe("Rosa la está diseñando");
    expect(present({ ...internal, status: "in_Design" }).notice).toBe("Diseño la está trabajando");
  });

  it("gives each payment its own tone and hides 'pending' before Caja", () => {
    const tones = ["Pending_Payment", "parcial", "pagado", "credito"].map((payment_status) => present({ ...internal, payment_status }).payment.tone);
    expect(tones).toEqual(["pending", "partial", "paid", "credit"]);
    expect(present(internal).showPaymentOnCard).toBe(false);
    expect(present({ ...internal, payment_status: "parcial" }).showPaymentOnCard).toBe(true);
    expect(present({ ...internal, status: "in_Quote" }).showPaymentOnCard).toBe(true);
  });

  it("turns off the link and the edition of a closed order, saying why", () => {
    const [link, edit] = present(internal).quick;
    expect([link.disabled, edit.disabled]).toEqual([false, false]);
    for (const [status, reason] of [["in_Delivered", "Esta orden ya se entregó"], ["Cancelled", "Esta orden está cancelada"]]) {
      for (const action of present({ ...internal, status }).quick) expect(action).toMatchObject({ disabled: true, reason });
    }
    expect(present({ ...internal, tracking_token: null }).quick[0]).toMatchObject({ disabled: true });
    expect(present({ ...internal, status: "in_Quote" }).quick[1].reason).toBe("No se puede editar mientras está en Caja");
  });

  it("lists in the menu only what is allowed, always starting with the detail", () => {
    expect(menuOf(present(internal))).toEqual(["view", "whatsapp", "cancel"]);
    expect(menuOf(present({ ...internal, client_contact: "" }))).toEqual(["view", "cancel"]);
    expect(menuOf(present({ ...internal, status: "in_Delivered", payment_status: "pagado" }))).toEqual(["view", "whatsapp", "archive"]);
  });
});

describe("an order as the Semi-Administrador sees it", () => {
  const own = { ...internal, seller_id: "semi-1", created_by: "semi-1" };

  it("puts the server's step forward in the button and the returns in the menu", () => {
    const forward = { key: "send_design_to_quote", title: "Enviar a Caja" };
    const back = { key: "return_design_to_sales", title: "Devolver a Ventas" };
    const view = present({ ...own, status: "in_Design" }, { actor: semiAdmin, operationalActions: [back, forward] });
    expect(view.primary).toEqual({ key: "send_design_to_quote", label: "Enviar a Caja", operational: forward });
    expect(menuOf(view)).toEqual(["view", "whatsapp", "return_design_to_sales", "cancel"]);
    expect(view.menu[2]).toMatchObject({ label: "Devolver a Ventas", operational: back });
  });

  it("sends nothing the server did not allow", () => {
    expect(present(own, { actor: semiAdmin }).primary).toMatchObject({ key: null, disabled: true });
    expect(present({ ...authorized, seller_id: "semi-1" }, { actor: semiAdmin }).primary).toMatchObject({ key: null, disabled: true });
  });

  it("calls a completed order ready to deliver, only for this role", () => {
    const completed = { ...own, status: "in_Completed", payment_status: "pagado" };
    expect(present(completed, { actor: semiAdmin })).toMatchObject({ title: "Lista para entregar", notice: "Falta entregarla al cliente" });
    expect(present(completed).title).toBe("Completada");
  });
});

describe("the dark card and the buttons of the open order", () => {
  const page = (order, { handoff, ...options } = {}) => getSellerPage(present(order, options), { handoff, isSemiAdmin: options.actor?.isSemiAdmin });
  const files = { preview_image: "https://files.test/v.png", order_file_url: '["https://files.test/a.pdf"]' };

  it.each([
    ["a new one", internal, { eyebrow: "Te toca a ti", title: "Envíala a Diseño" }, "send_to_designer"],
    ["one with the design of the client", { ...external, ...files }, { eyebrow: "Te toca a ti", title: "Envíala a Caja" }, "send_to_quote"],
    ["one that Caja authorized", { ...authorized, ...files }, { title: "Envíala a Producción" }, "route_production"],
    ["one in Diseño", { ...internal, status: "in_Design" }, { eyebrow: "Etapa 2 de 7", title: "Está en Diseño" }],
    ["one in Producción", { ...internal, status: "in_Production" }, { eyebrow: "Etapa 4 de 7", title: "Está en Producción", detail: "No tienes que hacer nada por ahora." }],
    ["a delivered one", { ...internal, status: "in_Delivered" }, { title: "Entregada al cliente", detail: "" }],
    ["a cancelled one", { ...internal, status: "cancelled", cancellation_reason: "Cambió de idea" }, { title: "Orden cancelada", detail: "Cambió de idea" }],
    ["a blocked one", { ...internal, operational_status: "blocked" }, { title: "Orden bloqueada" }],
  ])("says what is next with %s", (_name, order, summary, action) => {
    const shown = page(order);
    expect(shown.summary).toMatchObject(summary);
    expect(shown.primary?.key).toBe(action);
  });

  it("says what is missing before Caja, with nothing to press", () => {
    expect(page(external)).toMatchObject({ summary: { title: "Faltan adjuntos" } });
  });

  it("says who sent it back and why", () => {
    const back = { ...internal, return_reason: "Falta la medida", designer_profile: { name: "Mónica Pérez" } };
    expect(page(back)).toMatchObject({ summary: { eyebrow: "Mónica, de Diseño", title: "Devolvió la orden", detail: "Falta la medida" }, primary: { key: "send_to_designer" } });
    expect(page({ ...back, designer_profile: null }).summary.eyebrow).toBe("Diseño");
    expect(page({ ...external, return_reason: "Falta el monto" }).summary.eyebrow).toBe("Caja");
    const handoff = { cashier_name: "Rosa Gil", return_reason: "El monto no coincide" };
    expect(page({ ...internal, status: "in_Quote" }, { handoff })).toMatchObject({ summary: { eyebrow: "Rosa, de Caja", detail: "El monto no coincide" }, primary: { key: "return_to_cashier" } });
  });

  it("points a Semi-Administrador to Gestión", () => {
    expect(page({ ...internal, status: "in_Design" }, { actor: semiAdmin }).summary.detail).toBe("Lo que puedes hacer está en Gestión.");
  });

  describe("with invoices (ADR 0009)", () => {
    const invoiceOf = (status, more) => ({ id: "f1", order_id: internal.id, code: "F-1001", status, owner_id: "seller-1", ...more });
    const withInvoice = (order, invoice, options) => {
      const view = present(order, { invoicesOn: true, invoice, ...options });
      return { view, ...getSellerPage(view, options) };
    };
    const ready = { ...external, order_file_url: JSON.stringify(["https://files.test/a.pdf"]), preview_image: "https://files.test/v.png" };

    it("asks Ventas for the invoice of an order whose client brought the design, and only while the switch is on", () => {
      expect(withInvoice(ready, null)).toMatchObject({ primary: { key: "invoice", label: "Crear factura" }, summary: { title: "Crea la factura" }, view: { notice: "Falta su factura" } });
      expect(withInvoice(ready, invoiceOf("draft", { code: null }))).toMatchObject({ primary: { label: "Completar factura" }, summary: { title: "Termina la factura" } });
      expect(withInvoice(ready, null, { invoicesOn: false }).primary.key).toBe("send_to_quote");
      expect(withInvoice(internal, null).primary.key).toBe("send_to_designer");
      expect(withInvoice({ ...ready, seller_id: "semi-1", created_by: "semi-1" }, null, { actor: semiAdmin }).view.invoicing.canWrite).toBe(false);
    });

    it("corrects the one that Caja sent back instead of answering the return", () => {
      const back = withInvoice({ ...ready, return_reason: "El pago no ha llegado" }, invoiceOf("returned"), { handoff: { cashier_name: "Rosa Gil", return_reason: "El pago no ha llegado" } });
      expect(back).toMatchObject({ primary: { key: "invoice", label: "Corregir factura" }, summary: { title: "Devolvió la factura", detail: "El pago no ha llegado" } });
    });

    it("follows it in Caja", () => {
      const inQuote = { ...ready, status: "in_Quote" };
      expect(withInvoice(inQuote, invoiceOf("sent"))).toMatchObject({ primary: null, view: { notice: "Caja cobra la factura F-1001", primary: { disabled: true, reason: "Caja todavía no cobra la factura" } } });
      expect(withInvoice({ ...ready, ...authorized }, invoiceOf("partial")).primary.key).toBe("route_production");
      expect(withInvoice({ ...internal, status: "in_Quote" }, invoiceOf("paid")).view.notice).toBe("Factura autorizada");
    });

    it("does not show the draft of Diseño", () => {
      const draft = invoiceOf("draft", { owner_id: "designer-1" });
      expect(withInvoice({ ...internal, status: "in_Design", designer_id: "designer-1" }, draft).view.invoicing.invoice).toBeNull();
    });
  });
});
