import { describe, expect, it } from "vitest";
import {
  canChangeDesignerFiles,
  canDesignerCancel,
  canDesignerPass,
  getDesignerGaps,
  hasDesignerGaps,
} from "../utils/designerOrderRules";
import { getDesignerFileRecords } from "../utils/designerOrderFiles";
import { getOrderClients } from "../utils/orderListFilters";
import { filterDesignerOrders, summarizeDesignerOrders, DESIGNER_FILTER_DEFAULTS, DESIGNER_STAT_FILTERS } from "../utils/designerOrderFilters";
import { getDesignerPage, presentDesignerOrder } from "../utils/designerOrderView";
import { ME, makeDesignerOrder, makeFile } from "../test-utils/designer-orders";

const view = (order, files) => presentDesignerOrder(makeDesignerOrder(order, files), { actorId: ME });
const page = (order, files) => getDesignerPage(view(order, files), { actorId: ME });
const AUTHORIZED = { status: "in_Quote", payment_status: "pagado", production_authorized_at: "2026-12-24", production_authorized_by: "caja" };

describe("what a designer can do with an order", () => {
  it.each([
    ["a registered client", { client_id: null }],
    ["what the client asked for", { description: "  " }],
    ["the voucher", { preview_image: null }],
    ["the files", {}, []],
    ["the name of a file", {}, [makeFile("a.png", { public_label: "" })]],
    ["the area of a file", {}, [makeFile("a.png", { production_area_code: null })]],
    ["who is responsible for the area", { order_production_assignments: [] }],
    ["a file that did not finish entering", {}, [makeFile("a.png"), makeFile("b.png", null)]],
    ["an old file that is not in the catalogue", { order_file_url: '["https://otro.example/viejo.pdf"]' }],
  ])("does not leave Diseño without %s", (_name, order, files) => {
    expect(hasDesignerGaps(makeDesignerOrder(order, files))).toBe(true);
    expect(hasDesignerGaps(makeDesignerOrder())).toBe(false);
  });

  it("lets an express order leave without a voucher, never without its file", () => {
    expect(hasDesignerGaps(makeDesignerOrder({ express: true, preview_image: null }))).toBe(false);
    expect(hasDesignerGaps(makeDesignerOrder({ express: true, preview_image: null }, []))).toBe(true);
  });

  it.each([
    ["belongs to someone else", { designer_id: "otra" }],
    ["is blocked", { operational_status: "blocked" }],
    ["is archived", { is_archived_designer: true }],
    ["was archived by whoever created it", { is_archived: true }],
  ])("does nothing with an order that %s", (_name, order) => {
    for (const can of [canDesignerPass, canDesignerCancel, canChangeDesignerFiles]) expect(can(makeDesignerOrder(order), ME)).toBe(false);
    expect(view({ ...AUTHORIZED, ...order }).primary.disabled).toBe(true);
  });

  it("passes its order on until Producción has it, and cancels it only while nothing was paid", () => {
    for (const status of ["in_Design", "in_Quote"]) {
      expect(canDesignerPass(makeDesignerOrder({ status }), ME)).toBe(true);
      expect(canDesignerPass(makeDesignerOrder({ status }), "otro")).toBe(false);
      expect(canDesignerCancel(makeDesignerOrder({ status }), ME)).toBe(true);
      expect(canDesignerCancel(makeDesignerOrder({ status, payment_status: "parcial" }), ME)).toBe(false);
    }
    expect(canDesignerPass(makeDesignerOrder({ status: "in_Production" }), ME)).toBe(false);
    expect(canDesignerCancel(makeDesignerOrder({ operational_status: "blocked" }), ME)).toBe(false);
  });

  it("still corrects the files after sending the order", () => {
    expect(canChangeDesignerFiles(makeDesignerOrder({ status: "in_Production" }), ME)).toBe(true);
  });
});

describe("files of an order", () => {
  it("counts each file once, with both of its records", () => {
    const file = makeFile("banner.png");
    const order = makeDesignerOrder({ order_file_url: JSON.stringify([file.productionFile.url]) }, [file]);
    expect(getDesignerFileRecords(order)).toEqual([
      { name: "banner.png", url: file.productionFile.url, orderFile: file.orderFile, productionFile: file.productionFile },
    ]);
    expect(getDesignerGaps(order).files).toEqual({ total: 1, ready: 1, unregistered: 0 });
  });

  it("leaves out the receipts of Control de caja, the deleted files and the ones that did not finish uploading", () => {
    const files = [
      makeFile("recibo.png", null, { category: "payment" }),
      makeFile("borrado.png", {}, { deleted_at: "2026-12-24" }),
      makeFile("a-medias.png", null, { status: "pending" }),
      makeFile("otro-lugar.png", null, { provider: "supabase", bucket: "facturas" }),
    ];
    expect(getDesignerFileRecords(makeDesignerOrder({}, files))).toEqual([]);
  });

  it("always shows them in the same order", () => {
    const names = (files) => getDesignerFileRecords(makeDesignerOrder({}, files)).map((file) => file.name);
    expect(names([makeFile("b.png"), makeFile("a.png")])).toEqual(["a.png", "b.png"]);
    expect(names([makeFile("a.png"), makeFile("b.png")])).toEqual(["a.png", "b.png"]);
  });
});

describe("what the list says of each order", () => {
  it.each([
    ["Falta lo que pidió el cliente, el voucher y el archivo final", "Completar orden", { description: null, preview_image: null }, []],
    ["Falta preparar 1 archivo", "Completar orden", {}, [makeFile("a.png"), makeFile("b.png", { public_label: "" })]],
    ["Falta subir otra vez 1 archivo", "Completar orden", { order_file_url: '["https://otro.example/viejo.pdf"]' }],
    ["Falta su factura", "Crear factura", {}],
    ["La medida no coincide", "Corregir orden", { return_reason: " La medida no coincide ", returned_to_designer_at: "2026-12-24", preview_image: null }],
    ["Espera en Control de caja", "Sin pendientes", { status: "in_Quote" }],
    ["Pagada, falta pasarla a Producción", "Terminar de pasar", AUTHORIZED],
    ["Pagada. Falta el voucher", "Completar orden", { ...AUTHORIZED, preview_image: null }],
    ["Se está produciendo", "Sin pendientes", { status: "in_Production" }],
  ])("says «%s» and offers «%s»", (notice, label, order, files) => {
    const shown = view(order, files);
    expect(shown.notice).toBe(notice);
    expect(shown.primary.label).toBe(label);
  });

  it("explains every button that does not work", () => {
    for (const [order, reason] of [
      [{ status: "in_Quote" }, "Espera en Control de caja"],
      [{ status: "cancelled" }, "Esta orden está cancelada"],
      [{ operational_status: "blocked" }, "Esta orden está bloqueada"],
    ]) expect(view(order).primary).toMatchObject({ disabled: true, reason });
    const edit = (order) => view(order).quick.find((action) => action.key === "edit");
    expect(edit({})).toMatchObject({ disabled: false });
    expect(edit({ status: "in_Quote" })).toMatchObject({ disabled: true, reason: "Está en Control de caja: tráela de vuelta para editarla" });
  });

  it("only offers whoever works in Diseño to pass, cancel and mark 911", () => {
    const keys = (isDesigner) => presentDesignerOrder(makeDesignerOrder(), { actorId: ME, isDesigner }).menu.map((action) => action.key);
    expect(keys(true)).toEqual(expect.arrayContaining(["priority", "pass", "cancel"]));
    for (const key of ["priority", "pass", "cancel"]) expect(keys(false)).not.toContain(key);
  });
});

describe("what the open order says", () => {
  it("lists what the order needs to leave Diseño, while the invoice can go first", () => {
    const { checks, primary, summary } = page({ preview_image: null }, [makeFile("a.png"), makeFile("b.png", { public_label: "" })]);
    expect(checks.map(({ label, done, state }) => [label, done, state])).toEqual([["Lo que pidió el cliente", true, "Listo"], ["Voucher", false, "Falta"], ["Archivos", false, "1 de 2"], ["Factura", false, "Falta"]]);
    expect(primary).toMatchObject({ label: "Crear factura" });
    expect(summary).toEqual({ eyebrow: "Para enviarla a Control de caja", title: "Faltan 2 cosas", detail: "La factura puedes irla haciendo." });
    expect(page({ preview_image: null }).summary.title).toBe("Falta 1 cosa");
  });

  it("says first that the order is blocked or archived", () => {
    expect(page({ operational_status: "blocked", return_reason: "x", returned_to_designer_at: "2026-12-24" }).summary.title).toBe("Orden bloqueada");
    expect(page({ is_archived_designer: true }).summary.title).toBe("Orden archivada");
  });

  it("says where the order is once it left Diseño, with a button only if there is something to do", () => {
    expect(page({ status: "in_Quote" })).toMatchObject({ checks: [], primary: null, summary: { title: "Está en Control de caja" } });
    expect(page(AUTHORIZED)).toMatchObject({ checks: [], primary: { key: "pass_confirmed" }, summary: { eyebrow: "Pago confirmado", title: "Lista para Producción", detail: "No se cobra otra vez." } });
    expect(page({ ...AUTHORIZED, preview_image: null })).toMatchObject({ primary: null, summary: { title: "Falta 1 cosa" } });
    expect(page({ status: "in_Production" })).toMatchObject({ primary: null, summary: { eyebrow: "Etapa 4 de 7", title: "Está en Producción" } });
    expect(page({ status: "Cancelled", cancellation_reason: "Duplicada" }).summary).toEqual({ eyebrow: "", title: "Orden cancelada", detail: "Duplicada" });
  });

  it("offers only the buttons that work", () => {
    const keys = (order) => page(order).actions.map((action) => action.key);
    expect(keys({})).toEqual(["copy_link", "edit"]);
    expect(keys({ status: "in_Production" })).toEqual(["copy_link"]);
    expect(keys({ status: "in_Delivered" })).toEqual([]);
  });
});

describe("counters and filters", () => {
  const now = new Date("2026-12-24T15:00:00Z");
  const orders = [
    makeDesignerOrder({ id: "lista" }),
    makeDesignerOrder({ id: "incompleta", preview_image: null, client_id: "c2", client_name: "Hotel Marea", client_contact: "8295550100", delivery_date: "2026-12-20", order_type: "orden 911" }),
    makeDesignerOrder({ id: "devuelta", return_reason: "Falta", returned_to_designer_at: "2026-12-24" }),
    makeDesignerOrder({ id: "caja", status: "in_Quote", delivery_date: "2026-12-24" }),
    makeDesignerOrder({ id: "autorizada", ...AUTHORIZED }),
    makeDesignerOrder({ id: "archivada", is_archived_designer: true }),
    makeDesignerOrder({ id: "archivada-por-ventas", status: "in_Delivered", is_archived: true }),
  ];
  const find = (filters, search = "") => filterDesignerOrders(orders, { search, filters: { ...DESIGNER_FILTER_DEFAULTS, ...filters }, now }).map((order) => order.id);

  it("counts each order in one place, and shows the same ones when its counter is pressed", () => {
    expect(summarizeDesignerOrders(orders)).toEqual({ total: 7, active: 6, archived: 1, returned: 1, design: 2, quote: 1, waiting: 1 });
    expect(find(DESIGNER_STAT_FILTERS.design)).toEqual(["lista", "incompleta"]);
    expect(find(DESIGNER_STAT_FILTERS.quote)).toEqual(["caja"]);
    expect(find(DESIGNER_STAT_FILTERS.waiting)).toEqual(["autorizada"]);
    expect(find(DESIGNER_STAT_FILTERS.returned)).toEqual(["devuelta"]);
  });

  it("combines the filters", () => {
    expect(find({ work: "incomplete" })).toEqual(["incompleta"]);
    expect(find({ work: "ready", archive: "active" })).toEqual(["lista", "devuelta"]);
    expect(find({ delivery: "overdue" })).toEqual(["incompleta"]);
    expect(find({ delivery: "today" })).toEqual(["caja"]);
    expect(find({ priority: "urgent", client: "c2" })).toEqual(["incompleta"]);
    expect(find({ archive: "archived" })).toEqual(["archivada"]);
  });

  it("searches without accents and by phone", () => {
    expect(find({}, "hotel MAREA")).toEqual(["incompleta"]);
    expect(find({}, "829-555")).toEqual(["incompleta"]);
    expect(find({}, "cafe aurora")).toHaveLength(6);
    expect(find({}, "nadie")).toEqual([]);
  });

  it("lists each client once, by name", () => {
    expect(getOrderClients(orders)).toEqual([{ id: "c1", name: "Café Aurora" }, { id: "c2", name: "Hotel Marea" }]);
  });
});
