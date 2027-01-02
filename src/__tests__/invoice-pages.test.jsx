// The screens of an invoice: whoever writes it, Control de caja and Administración.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ service: {}, list: null, requests: [] }));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc: async () => ({ data: mocks.requests, error: null }) } }));
vi.mock("../services/profilesService", () => ({ getProfileName: async () => ({ data: { name: "Mónica Pérez" }, error: null }) }));
vi.mock("../components/orders/OrderVoucherPreview", () => ({ default: ({ title }) => <div>{title || "voucher"}</div> }));
vi.mock("../components/orders/OrderFileThumbnail", () => ({ default: ({ name }) => <img alt={name} /> }));
vi.mock("../services/invoicesService", async (original) => {
  const { getInvoiceError, isInvoiceStale } = await original();
  const call = (name) => (...args) => mocks.service[name](...args);
  return { getInvoiceError, isInvoiceStale, ...Object.fromEntries(["saveInvoice", "voidInvoice", "readInvoice", "uploadReceipt", "collectInvoice", "correctInvoice", "correctSentInvoice", "getCashCount", "changeBillingCode", "findInvoiceWithCode", "returnInvoice", "registerInvoice", "takeBackInvoice", "undoConfirmation", "passConfirmedOrder", "attachOfficialInvoice", "takeInvoiceReview"].map((name) => [name, call(name)])) };
});
vi.mock("../utils/imageValidation", async (original) => ({ ...await original(), validateImage: async () => ({ isValid: true }) }));
vi.mock("../hooks/useInvoiceList", () => ({
  useInvoiceList: () => mocks.list,
  useListedInvoice: (list, id) => list.all.find((invoice) => invoice.id === id) || null,
}));
vi.mock("../components/invoices/InvoiceBoard", () => ({
  default: ({ list, onAction }) => list.all.map((invoice) => <button key={invoice.id} type="button" onClick={() => onAction({ key: "view" }, invoice)}>{`abrir ${invoice.code}`}</button>),
}));

import AdminInvoicesModule from "../components/admin-invoices/AdminInvoicesModule";
import CashCountWindow from "../components/invoices/CashCountWindow";
import CorrectInvoiceWindow from "../components/invoices/CorrectInvoiceWindow";
import OrderInvoice from "../components/invoices/OrderInvoice";
import ConfirmInvoicePage from "../components/quote/ConfirmInvoicePage";
import QuoteInvoices from "../components/quote/QuoteInvoices";

import { makeDesignerOrder } from "../test-utils/designer-orders";

const order = makeDesignerOrder({ id: "9f3a409f-1111-4111-8111-111111111111", client_name: "Boutique Lía", client_contact: "8095550111", designer_id: "monica", description: null, updated_at: "v1" });
const ready = { ...order, description: "Letrero" };
const invoice = {
  id: "f1", version: 3, order_id: order.id, code: "F-1001", status: "sent", owner_id: "monica", owner_name: "Mónica Pérez", client_id: "c1", client_name: "Boutique Lía", client_phone: "8095550111",
  total: 10000, paid: 0, balance: 10000, discount: 0, payment_plan: "full", planned_amount: null, client_location: "shop",
  items: [{ position: 1, description: "Letrero", quantity: 1, unit_price: 10000, amount: 10000 }], payments: [], order: { ...order, status: "in_Quote" }, sent_at: "2026-12-25T18:00:00Z",
};
const button = (name) => screen.getByRole("button", { name });
const press = (name) => act(async () => { fireEvent.click(button(name)); });
const write = (field, value) => fireEvent.change(field, { target: { value } });

const paste = () => act(async () => { fireEvent.paste(document.body, { clipboardData: { files: [new File(["x"], "recibo.png", { type: "image/png" })] } }); });

beforeEach(() => {
  mocks.requests = [];
  mocks.service = {
    saveInvoice: vi.fn(async () => ({ data: { ...invoice }, error: null })),
    voidInvoice: vi.fn(async () => ({ error: null })),
    readInvoice: vi.fn(async () => ({ data: invoice, error: null })),
    changeBillingCode: vi.fn(async () => ({ data: invoice, error: null })),
    findInvoiceWithCode: vi.fn(async () => ({ data: null, error: null })),
    uploadReceipt: vi.fn(async () => ({ receipt: { fileId: "r1", storedUrl: "r2://files/recibo.png" } })),
    collectInvoice: vi.fn(async () => ({ data: invoice, error: null })),
    registerInvoice: vi.fn(async () => ({ data: invoice, error: null })),
    takeBackInvoice: vi.fn(async () => ({ data: invoice, error: null })),
    undoConfirmation: vi.fn(async () => ({ data: invoice, error: null })),
    passConfirmedOrder: vi.fn(async () => ({ data: true, error: null })),
    attachOfficialInvoice: vi.fn(async () => ({ data: invoice, error: null })),
    correctSentInvoice: vi.fn(async () => ({ data: invoice, error: null })),
    takeInvoiceReview: vi.fn(async () => ({ error: null })),
  };
  mocks.list = { all: [invoice], invoices: [invoice], loaded: true, failed: false, refresh: vi.fn(async () => true) };
});

describe("whoever has the order", () => {
  const open = async (props) => {
    const spies = { onBack: vi.fn(), onSaved: vi.fn(async () => {}), onMessage: vi.fn() };
    await act(async () => { render(<OrderInvoice order={ready} invoice={null} actorId="monica" canWrite {...spies} {...props} />); });
    return spies;
  };

  it("writes an invoice and sends it to Control de caja, not before it is complete", async () => {
    const { onBack, onMessage } = await open();
    expect(button("Enviar a Control de caja")).toBeDisabled();
    write(screen.getByRole("textbox", { name: /^Descripción/ }), "Letrero");
    write(screen.getByRole("textbox", { name: /^Precio/ }), "10000");
    await press("Enviar a Control de caja");
    expect(mocks.service.saveInvoice).toHaveBeenCalledWith(expect.objectContaining({ order: ready, invoice: null, send: true, input: expect.objectContaining({ items: [{ description: "Letrero", quantity: 1, unit_price: 10000 }], payment_plan: "full" }) }));
    expect(onMessage).toHaveBeenCalledWith("Factura F-1001 enviada a Control de caja");
    expect(onBack).toHaveBeenCalled();
  });

  it("sends the one of a client that paid by WhatsApp only with the photo", async () => {
    await open();
    write(screen.getByRole("textbox", { name: /^Descripción/ }), "Letrero");
    write(screen.getByRole("textbox", { name: /^Precio/ }), "10000");
    expect(screen.getByText("En caja reciben el dinero y confirman el pago.")).toBeInTheDocument();
    await press("Por WhatsApp");
    await press("Una parte");
    write(screen.getByRole("textbox", { name: "Monto que pagó" }), "4000");
    expect(button("Enviar a Control de caja")).toBeDisabled();
    await paste();
    await press("Enviar a Control de caja");
    expect(mocks.service.saveInvoice).toHaveBeenCalledWith(expect.objectContaining({ send: true, input: expect.objectContaining({ client_location: "whatsapp", payment_plan: "partial", planned_amount: 4000, receipt_file_id: "r1" }) }));
  });

  it("takes as the receipt a photo that the client already sent, without uploading it again", async () => {
    mocks.requests = [{ id: "q1", body: "Ya pagó", files: [{ id: "p9", name: "pago.jpg", reference: "r2://files/pago.jpg" }] }];
    await open();
    write(screen.getByRole("textbox", { name: /^Descripción/ }), "Letrero");
    write(screen.getByRole("textbox", { name: /^Precio/ }), "10000");
    await press(/WhatsApp/);
    await press("Usar pago.jpg");
    expect(screen.queryByRole("button", { name: "Usar pago.jpg" })).not.toBeInTheDocument();
    await press("Enviar a Control de caja");
    expect(mocks.service.uploadReceipt).not.toHaveBeenCalled();
    expect(mocks.service.saveInvoice).toHaveBeenCalledWith(expect.objectContaining({ input: expect.objectContaining({ receipt_file_id: "p9" }) }));
  });

  it("does not send an order that lacks something, but its quote already goes to the client", async () => {
    const openWindow = vi.spyOn(window, "open").mockImplementation(() => null);
    await open({ order: { ...ready, preview_image: null } });
    expect(button("Mandar cotización")).toBeDisabled();
    write(screen.getByRole("textbox", { name: /^Precio/ }), "10000");
    expect(screen.getByText("Completa primero la orden. Falta el voucher.")).toBeInTheDocument();
    expect(button("Enviar a Control de caja")).toBeDisabled();
    await press("Mandar cotización");
    const message = decodeURIComponent(openWindow.mock.calls[0][0]);
    expect(message).toContain("18095550111");
    expect(message).toContain("Esta es tu cotización");
    expect(mocks.service.saveInvoice).not.toHaveBeenCalled();
    openWindow.mockRestore();
  });

  it("sends without a charge only with the reason, and says who approves it", async () => {
    await open();
    await press("No se cobra");
    expect(screen.queryByRole("button", { name: "Mandar cotización" })).not.toBeInTheDocument();
    expect(button("Enviar a Control de caja")).toBeDisabled();
    write(screen.getByLabelText("¿Por qué no se cobra?"), "Garantía");
    await press("Enviar a Control de caja");
    expect(mocks.service.saveInvoice).toHaveBeenCalledWith(expect.objectContaining({ send: true, input: expect.objectContaining({ free_reason: "Garantía" }) }));
  });

  it("brings the order back to change it", async () => {
    const { onMessage } = await open({ order: { ...ready, status: "in_Quote" }, invoice, canWrite: false });
    await press("Traer de vuelta");
    expect(mocks.service.takeBackInvoice).toHaveBeenCalledWith(invoice);
    expect(onMessage).toHaveBeenCalledWith("La orden volvió a Diseño", undefined);
  });

  it("keeps what was written if it could not be sent", async () => {
    mocks.service.saveInvoice.mockResolvedValue({ data: null, error: { message: "Failed to fetch" } });
    const { onBack } = await open();
    write(screen.getByRole("textbox", { name: /^Descripción/ }), "Letrero");
    write(screen.getByRole("textbox", { name: /^Precio/ }), "10000");
    await press("Enviar a Control de caja");
    expect(screen.getByRole("textbox", { name: /^Descripción/ })).toHaveValue("Letrero");
    expect(onBack).not.toHaveBeenCalled();
  });

  it("only reads the one that Control de caja has, sends it to the client, and can take it back with a reason", async () => {
    const openWindow = vi.spyOn(window, "open").mockImplementation(() => null);
    const { onBack } = await open({ invoice, canWrite: false, share: true });
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    await press("Enviar por WhatsApp");
    expect(decodeURIComponent(openWindow.mock.calls[0][0])).toContain("tu factura F-1001");
    openWindow.mockRestore();
    await press(/^Más/);
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Anular factura" })); });
    await press("Hay un precio equivocado");
    await act(async () => { fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Anular factura" })); });
    expect(mocks.service.voidInvoice).toHaveBeenCalledWith(invoice, "Hay un precio equivocado");
    expect(onBack).toHaveBeenCalled();
  });
});

describe("Control de caja", () => {
  const setup = (more, answer = { problem: "" }, props = {}) => {
    const spies = { onCollect: vi.fn(async () => answer), onRegister: vi.fn(async () => answer), onPass: vi.fn(async () => answer), onAttach: vi.fn(async () => answer), onUploadReceipt: vi.fn(async () => ({ receipt: { fileId: "r2", storedUrl: "r2://files/resto.png" } })), onAction: vi.fn(), onBack: vi.fn() };
    render(<ConfirmInvoicePage invoice={{ ...invoice, ...more }} userId="julia" menu={[]} busy={false} {...spies} {...props} />);
    return spies;
  };

  const CONFIRM = "Confirmar y pasar a Producción";
  const code = () => screen.getByRole("textbox", { name: "Código de facturación" });

  it("registers what a client pays in the shop, with nothing chosen beforehand, and sends it to Producción with one button", async () => {
    const { onCollect } = setup();
    expect(button(CONFIRM)).toBeDisabled();
    await press("Una parte");
    write(screen.getByRole("textbox", { name: "Monto recibido" }), "4000");
    await press("Efectivo");
    expect(button(CONFIRM)).toBeDisabled();
    write(code(), " B-77 ");
    await press(CONFIRM);
    expect(onCollect).toHaveBeenCalledWith(expect.objectContaining({ mode: "partial", amount: 4000, method: "cash", code: "B-77", receiptId: null }));
  });

  it("confirms what a client says to have paid by WhatsApp, with the code", async () => {
    const { onCollect } = setup({ client_location: "whatsapp", payment_plan: "partial", planned_amount: 4000, receipt_file_id: "r1" });
    expect(screen.getByRole("textbox", { name: "Monto recibido" })).toHaveValue("4,000");
    expect(button(CONFIRM)).toBeDisabled();
    write(code(), "B-77");
    await press(CONFIRM);
    expect(onCollect).toHaveBeenCalledWith(expect.objectContaining({ mode: "partial", amount: 4000, method: "transfer", code: "B-77" }));
  });

  it("asks for the photo when the rest is transferred, and not for the code again", async () => {
    const { onCollect } = setup({ client_location: "whatsapp", status: "partial", paid: 4000, balance: 6000, billing_code: "B-77", order: { ...invoice.order, status: "in_Production" } });
    await press("Cobrar el resto");
    expect(screen.queryByRole("textbox", { name: "Código de facturación" })).not.toBeInTheDocument();
    await press("Todo");
    await press("Transferencia");
    expect(button("Registrar pago")).toBeDisabled();
    await paste();
    await press("Registrar pago");
    expect(onCollect).toHaveBeenCalledWith(expect.objectContaining({ mode: "full", method: "transfer", receiptId: "r2" }));
  });

  it("does not collect the rest of one without code until it is added", async () => {
    const { onAction } = setup({ status: "partial", paid: 4000, balance: 6000, billing_code: null, order: { ...invoice.order, status: "in_Production" } });
    await press("Cobrar el resto");
    await press("Todo");
    await press("Efectivo");
    expect(button("Registrar pago")).toBeDisabled();
    await press("Agregar código");
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ key: "code" }), expect.anything());
  });

  it("does not collect the order that is blocked", () => {
    setup({ order: { ...invoice.order, operational_status: "blocked" } });
    expect(screen.getAllByText("La orden está bloqueada.")[0]).toBeInTheDocument();
    expect(button(CONFIRM)).toBeDisabled();
  });

  it("says why it was not saved and keeps the payment", async () => {
    setup({}, { problem: "Revisa tu conexión." });
    await press("Todo");
    await press("Efectivo");
    write(code(), "B-77");
    await press(CONFIRM);
    // Beside the button that was pressed.
    expect(within(screen.getByRole("region", { name: "Siguiente paso" })).getByRole("alert")).toHaveTextContent("Revisa tu conexión.");
    expect(code()).toHaveValue("B-77");
  });

  it("says which invoice already has the code, without stopping whoever writes it", async () => {
    mocks.service.findInvoiceWithCode.mockResolvedValue({ data: { code: "F-1002", client_name: "Colmado La Esquina" }, error: null });
    setup();
    await press("Todo");
    await press("Efectivo");
    write(code(), "B-77");
    expect(await screen.findByText(/ya lo tiene la F-1002 de Colmado La Esquina/)).toBeInTheDocument();
    expect(mocks.service.findInvoiceWithCode).toHaveBeenCalledExactlyOnceWith("B-77", "f1");
    expect(button(CONFIRM)).toBeEnabled();
    write(code(), "B-78");
    expect(screen.queryByText(/ya lo tiene/)).not.toBeInTheDocument();
  });

  it("says at once that the payment was saved or that it failed, while the lists are read again", async () => {
    const onMessage = vi.fn();
    mocks.service.collectInvoice = vi.fn(async () => ({ data: null, error: new Error("Failed to fetch") }));
    // A reading that does not end.
    const onSaved = vi.fn(() => new Promise(() => {}));
    await act(async () => { render(<MemoryRouter><QuoteInvoices open={invoice} newOrders={{}} header={{ page: {}, list: {} }} onOpen={vi.fn()} onClose={vi.fn()} onSaved={onSaved} onMessage={onMessage} /></MemoryRouter>); });
    await press("Todo");
    await press("Efectivo");
    write(code(), "B-77");
    await press(CONFIRM);
    expect(within(screen.getByRole("region", { name: "Siguiente paso" })).getByRole("alert")).toBeInTheDocument();
    mocks.service.collectInvoice.mockResolvedValue({ data: invoice, error: null });
    await press(CONFIRM);
    expect(onMessage).toHaveBeenCalledExactlyOnceWith("Pago confirmado");
    expect(button("Confirmando…")).toBeDisabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("the day of Control de caja", () => {
  const pay = (id, amount, method, person, more = {}) => ({ id, amount, method, reference: null, received_at: "2026-12-26T15:00:00Z", received_by: person, received_by_name: person, invoice_code: "F-1", billing_code: null, client_name: "Boutique Lía", voided: false, ...more });
  it("adds it by person and by way, without what was voided and with what was given back", async () => {
    mocks.service.getCashCount = vi.fn(async () => ({ data: [pay("1", 1000, "cash", "Rosa"), pay("2", 500, "card", "Rosa"), pay("3", 700, "cash", "Ana"), pay("4", -200, "cash", "Ana"), pay("5", 9000, "cash", "Ana", { voided: true })], error: null }));
    await act(async () => { render(<CashCountWindow onClose={vi.fn()} />); });
    const rows = screen.getAllByRole("row").map((row) => [...row.cells].map((cell) => cell.textContent));
    expect(rows).toEqual([
      ["Quién cobró", "Efectivo", "Tarjeta", "Transferencia", "Total"],
      ["Ana", "RD$ 500", "RD$ 0", "RD$ 0", "RD$ 500"],
      ["Rosa", "RD$ 1,000", "RD$ 500", "RD$ 0", "RD$ 1,500"],
      ["Total del día", "RD$ 1,500", "RD$ 500", "RD$ 0", "RD$ 2,000"],
    ]);
    expect(screen.getByText("Devuelto RD$ 200")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /No cuentan/ })).toBeInTheDocument();
    await act(async () => write(screen.getByLabelText("Día"), "2026-12-20"));
    expect(mocks.service.getCashCount).toHaveBeenLastCalledWith("2026-12-20");
    await act(async () => write(screen.getByLabelText("Día"), "2099-01-01"));
    expect(mocks.service.getCashCount).toHaveBeenCalledTimes(2);
  });
});

describe("Administración", () => {
  const open = async (path = "/dashboard?tab=invoices") => {
    const onMessage = vi.fn();
    await act(async () => { render(<MemoryRouter initialEntries={[path]}><AdminInvoicesModule userId="rosa" onMessage={onMessage} /></MemoryRouter>); });
    return onMessage;
  };

  it("does not collect, but voids one with payments", async () => {
    mocks.list.all = [{ ...invoice, status: "partial", paid: 4000, balance: 6000, payments: [{ id: "p1", amount: 4000, method: "cash", received_at: "2026-12-25T19:00:00Z" }] }];
    const onMessage = await open();
    await press("abrir F-1001");
    expect(screen.queryByRole("button", { name: /pago|Cobrar/i })).not.toBeInTheDocument();
    await press(/^Más/);
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Anular factura" })); });
    expect(screen.getByText(/Ya tiene un pago registrado/)).toBeInTheDocument();
    await press("Hay un monto equivocado");
    await act(async () => { fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Anular factura" })); });
    await waitFor(() => expect(onMessage).toHaveBeenCalledWith("success", "Factura F-1001 anulada"));
  });

  it("corrects one that is collected: what is left to collect, or what is given back and how", async () => {
    const paid = { ...invoice, status: "paid", paid: 10000, balance: 0, order: { ...order, status: "in_Production" } };
    mocks.service.correctInvoice = vi.fn(async () => ({ data: {}, error: null }));
    const spies = { onSaved: vi.fn(async () => {}), onMessage: vi.fn(), onClose: vi.fn() };
    render(<CorrectInvoiceWindow invoice={paid} {...spies} />);
    const save = () => button("Guardar corrección");
    expect(save()).toHaveAttribute("title", "Todavía no cambias nada");
    write(screen.getByRole("textbox", { name: /^Precio/ }), "12000");
    expect(screen.getByText("Queda por cobrar").nextSibling).toHaveTextContent("RD$ 2,000");
    write(screen.getByRole("textbox", { name: /^Precio/ }), "8,500");
    expect(screen.getByText("Se le devuelve").nextSibling).toHaveTextContent("RD$ 1,500");
    write(screen.getByLabelText("¿Por qué se corrige?"), "Era más pequeño");
    expect(save()).toBeDisabled();
    await press("Efectivo");
    await press("Guardar corrección");
    expect(mocks.service.correctInvoice).toHaveBeenCalledWith(paid, { items: [{ description: "Letrero", quantity: 1, unit_price: 8500 }], discount: 0, reason: "Era más pequeño", refundMethod: "cash" });
    expect(spies.onMessage).toHaveBeenCalledWith("Factura F-1001 corregida", "success");
    expect(spies.onClose).toHaveBeenCalled();
  });

  it("does not leave a delivered order owing", () => {
    render(<CorrectInvoiceWindow invoice={{ ...invoice, status: "paid", paid: 10000, balance: 0, order: { ...order, status: "in_Delivered" } }} onSaved={vi.fn()} onMessage={vi.fn()} onClose={vi.fn()} />);
    write(screen.getByRole("textbox", { name: /^Precio/ }), "12000");
    expect(button("Guardar corrección")).toHaveAttribute("title", "La orden ya se entregó: cobra la diferencia en otra orden");
  });

  it("corrects the billing code of one that is collected", async () => {
    mocks.list.all = [{ ...invoice, status: "paid", paid: 10000, balance: 0, billing_code: "B-7" }];
    const onMessage = await open();
    await press("abrir F-1001");
    await press(/^Más/);
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Corregir código" })); });
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Guardar código" })).toBeDisabled();
    write(dialog.getByRole("textbox"), "B-77");
    await act(async () => { fireEvent.click(dialog.getByRole("button", { name: "Guardar código" })); });
    expect(mocks.service.changeBillingCode).toHaveBeenCalledWith(mocks.list.all[0], "B-77");
    expect(onMessage).toHaveBeenCalledWith("success", "Código de facturación guardado");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("the only page of Control de caja", () => {
  const waiting = { ...invoice, order: { ...order, status: "in_Quote", description: "Letrero de 4x8 para la puerta", files: [] } };
  const spies = () => ({ onClose: vi.fn(), onSaved: vi.fn(async () => true), onMessage: vi.fn() });
  const open = async (shown = waiting, props = {}) => {
    const all = { ...spies(), ...props };
    await act(async () => { render(<MemoryRouter><QuoteInvoices list={mocks.list} isShown={false} open={shown} userId="carla" header={{ list: {}, page: {}, bell: null }} onOpen={vi.fn()} {...all} /></MemoryRouter>); });
    return all;
  };
  const code = () => screen.getByRole("textbox", { name: /código/i });
  const fromMenu = async (name) => {
    await press(/^Más/);
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name })); });
  };
  const inWindow = (name) => act(async () => { fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name })); });

  it("reads the work beside the invoice, and can save only its code", async () => {
    const { onMessage } = await open();
    expect(mocks.service.takeInvoiceReview).toHaveBeenCalledWith("f1", true);
    expect(screen.getByText("Letrero de 4x8 para la puerta")).toBeInTheDocument();
    expect(button("Guardar solo el código")).toBeDisabled();
    write(code(), " B-88 ");
    await press("Guardar solo el código");
    expect(mocks.service.registerInvoice).toHaveBeenCalledWith(waiting, "B-88");
    expect(mocks.service.collectInvoice).not.toHaveBeenCalled();
    expect(onMessage).toHaveBeenCalledWith("Código guardado. Falta el pago");
  });

  it("stays open and says why when the code could not be saved", async () => {
    mocks.service.registerInvoice.mockResolvedValue({ error: { message: "INVOICE_STALE" } });
    const { onClose } = await open();
    write(code(), "B-88");
    await press("Guardar solo el código");
    expect(screen.getByText(/Alguien cambió esta factura antes que tú/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("warns that the invoice changed after it was registered, and does not confirm it until its code is saved again", async () => {
    await open({ ...waiting, billing_code: "B-88", reviewed_at: null });
    expect(screen.getByText(/Cambió después de registrarla con el código B-88/)).toBeInTheDocument();
    await press("Todo");
    await press("Efectivo");
    expect(button("Confirmar y pasar a Producción")).toBeDisabled();
    await press("Guardar solo el código");
    expect(mocks.service.registerInvoice).toHaveBeenCalledWith(expect.anything(), "B-88");
  });

  it("says who else has it open", async () => {
    await open({ ...waiting, reviewing_by: "luisa", reviewing_by_name: "Luisa Mota" });
    expect(screen.getByText(/Luisa Mota tiene abierta esta orden/)).toBeInTheDocument();
  });

  it("sends back to Diseño what is wrong, with the reason", async () => {
    mocks.service.returnInvoice = vi.fn(async () => ({ error: null }));
    await open();
    await fromMenu("Devolver a Diseño");
    await press("El precio no es el correcto");
    await inWindow("Devolver a Diseño");
    expect(mocks.service.returnInvoice).toHaveBeenCalledWith(waiting, "El precio no es el correcto");
  });

  it("corrects a wrong price before the payment, with the reason", async () => {
    await open();
    await fromMenu("Corregir factura");
    const dialog = within(screen.getByRole("dialog"));
    write(dialog.getByRole("textbox", { name: /^Precio/ }), "9000");
    write(dialog.getByLabelText("¿Por qué se corrige?"), "Era otro precio");
    await inWindow("Guardar corrección");
    expect(mocks.service.correctSentInvoice).toHaveBeenCalledWith(waiting, { items: [{ description: "Letrero", quantity: 1, unit_price: 9000 }], discount: 0, reason: "Era otro precio" });
  });

  const paid = { ...waiting, status: "paid", paid: 10000, balance: 0, billing_code: "B-88", reviewed_at: "2026-12-25T19:00:00Z", authorized_at: "2026-12-25T19:00:00Z" };

  it("finishes passing a paid order only when nothing is missing, without charging it again", async () => {
    await open({ ...paid, order: { ...waiting.order, missing: ["people"] } });
    expect(button("Terminar de pasar")).toBeDisabled();
    expect(button("Terminar de pasar")).toHaveAttribute("title", expect.stringContaining("quién lo produce"));
  });

  it("finishes passing a paid order that lacks nothing", async () => {
    const shown = { ...paid, order: { ...waiting.order, missing: [] } };
    await open(shown);
    await press("Terminar de pasar");
    expect(mocks.service.passConfirmedOrder).toHaveBeenCalledWith(shown.order);
    expect(mocks.service.collectInvoice).not.toHaveBeenCalled();
  });

  it("undoes a confirmation with its reason, while nobody started it", async () => {
    const shown = { ...paid, order: { ...waiting.order, status: "in_Production", is_started: false } };
    await open(shown);
    await fromMenu("Deshacer confirmación");
    await press("El pago no llegó");
    await inWindow("Deshacer confirmación");
    expect(mocks.service.undoConfirmation).toHaveBeenCalledWith(shown, "El pago no llegó");
  });

  it("does not offer to undo what somebody already started", async () => {
    await open({ ...paid, order: { ...waiting.order, status: "in_Production", is_started: true } });
    await press(/^Más/);
    expect(screen.queryByRole("menuitem", { name: "Deshacer confirmación" })).not.toBeInTheDocument();
  });

  it("leaves what is not charged to Administración, who approves it without a code", async () => {
    const free = { ...waiting, total: 0, balance: 0, free_reason: "Garantía" };
    await open(free);
    expect(button("Confirmar y pasar a Producción")).toBeDisabled();
    expect(button("Confirmar y pasar a Producción")).toHaveAttribute("title", "Una orden sin cobro la aprueba Administración");
    expect(screen.queryByRole("textbox", { name: /código/i })).not.toBeInTheDocument();
  });

  it("lets Administración approve what is not charged", async () => {
    const free = { ...waiting, total: 0, balance: 0, free_reason: "Garantía" };
    await open(free, { isAdmin: true });
    await press("Confirmar y pasar a Producción");
    expect(mocks.service.collectInvoice).toHaveBeenCalledWith(free, expect.objectContaining({ mode: "full", amount: 0, method: null, code: "" }));
  });

  it("gives the official invoice to whoever attends the client", async () => {
    await open({ ...paid, order: { ...waiting.order, status: "in_Production" } });
    await paste();
    expect(mocks.service.attachOfficialInvoice).toHaveBeenCalledWith(expect.objectContaining({ id: "f1" }), "r1");
  });
});
