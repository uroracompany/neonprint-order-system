// The screens of an invoice: whoever writes it, Caja and Administración.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ service: {}, list: null, requests: [] }));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc: async () => ({ data: mocks.requests, error: null }) } }));
vi.mock("../components/orders/OrderFileThumbnail", () => ({ default: ({ name }) => <img alt={name} /> }));
vi.mock("../services/invoicesService", async (original) => {
  const { getInvoiceError, isInvoiceStale } = await original();
  const call = (name) => (...args) => mocks.service[name](...args);
  return { getInvoiceError, isInvoiceStale, ...Object.fromEntries(["saveInvoice", "voidInvoice", "readInvoice", "uploadReceipt", "collectInvoice", "correctInvoice", "getCashCount", "changeBillingCode", "findInvoiceWithCode", "returnInvoice", "setInvoiceFlow", "readLastFlowChange", "isBillingControlOn", "setBillingControl", "readLastControlChange", "reviewInvoice", "correctInvoiceInReview", "takeInvoiceReview"].map((name) => [name, call(name)])) };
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
import CollectInvoicePage from "../components/quote/CollectInvoicePage";
import QuoteInvoices from "../components/quote/QuoteInvoices";

const order = { id: "9f3a409f-1111-4111-8111-111111111111", status: "in_Design", client_id: "c1", client_name: "Boutique Lía", client_contact: "8095550111", updated_at: "v1" };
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
    setInvoiceFlow: vi.fn(async () => ({ data: true, error: null })),
    readLastFlowChange: vi.fn(async () => ({ data: null })),
    isBillingControlOn: vi.fn(async () => ({ data: false, error: null })),
    setBillingControl: vi.fn(async () => ({ data: true, error: null })),
    readLastControlChange: vi.fn(async () => ({ data: null })),
    reviewInvoice: vi.fn(async () => ({ data: invoice, error: null })),
    correctInvoiceInReview: vi.fn(async () => ({ data: invoice, error: null })),
    takeInvoiceReview: vi.fn(async () => ({ error: null })),
  };
  mocks.list = { all: [invoice], invoices: [invoice], enabled: false, loaded: true, failed: false, refresh: vi.fn(async () => true) };
});

describe("whoever has the order", () => {
  const open = async (props) => {
    const spies = { onBack: vi.fn(), onSaved: vi.fn(async () => {}), onMessage: vi.fn() };
    await act(async () => { render(<OrderInvoice order={order} invoice={null} actorId="monica" canWrite {...spies} {...props} />); });
    return spies;
  };

  it("writes an invoice and sends it to Caja, not before it is complete", async () => {
    const { onBack, onMessage } = await open();
    expect(button("Enviar a Caja")).toBeDisabled();
    write(screen.getByRole("textbox", { name: /^Descripción/ }), "Letrero");
    write(screen.getByRole("textbox", { name: /^Precio/ }), "10000");
    await press("Enviar a Caja");
    expect(mocks.service.saveInvoice).toHaveBeenCalledWith(expect.objectContaining({ order, invoice: null, send: true, input: expect.objectContaining({ items: [{ description: "Letrero", quantity: 1, unit_price: 10000 }], payment_plan: "full" }) }));
    expect(onMessage).toHaveBeenCalledWith("Factura F-1001 enviada");
    expect(onBack).toHaveBeenCalled();
  });

  it("sends the one of a client that paid by WhatsApp only with the photo", async () => {
    await open();
    write(screen.getByRole("textbox", { name: /^Descripción/ }), "Letrero");
    write(screen.getByRole("textbox", { name: /^Precio/ }), "10000");
    expect(screen.getByText("Caja recibe el dinero y registra el pago.")).toBeInTheDocument();
    await press("Por WhatsApp");
    await press("Una parte");
    write(screen.getByRole("textbox", { name: "Monto que pagó" }), "4000");
    expect(button("Enviar a Caja")).toBeDisabled();
    await paste();
    await press("Enviar a Caja");
    expect(mocks.service.saveInvoice).toHaveBeenCalledWith(expect.objectContaining({ send: true, input: expect.objectContaining({ client_location: "whatsapp", payment_plan: "partial", planned_amount: 4000, receipt_file_id: "r1" }) }));
  });

  it("takes as the receipt a photo that Ventas already sent, without uploading it again", async () => {
    mocks.requests = [{ id: "q1", body: "Ya pagó", files: [{ id: "p9", name: "pago.jpg", reference: "r2://files/pago.jpg" }] }];
    await open();
    write(screen.getByRole("textbox", { name: /^Descripción/ }), "Letrero");
    write(screen.getByRole("textbox", { name: /^Precio/ }), "10000");
    await press(/WhatsApp/);
    await press("Usar pago.jpg");
    expect(screen.queryByRole("button", { name: "Usar pago.jpg" })).not.toBeInTheDocument();
    await press("Enviar a Caja");
    expect(mocks.service.uploadReceipt).not.toHaveBeenCalled();
    expect(mocks.service.saveInvoice).toHaveBeenCalledWith(expect.objectContaining({ input: expect.objectContaining({ receipt_file_id: "p9" }) }));
  });

  it("keeps what was written if it could not be sent", async () => {
    mocks.service.saveInvoice.mockResolvedValue({ data: null, error: { message: "Failed to fetch" } });
    const { onBack } = await open();
    write(screen.getByRole("textbox", { name: /^Descripción/ }), "Letrero");
    write(screen.getByRole("textbox", { name: /^Precio/ }), "10000");
    await press("Enviar a Caja");
    expect(screen.getByRole("textbox", { name: /^Descripción/ })).toHaveValue("Letrero");
    expect(onBack).not.toHaveBeenCalled();
  });

  it("only reads the one that Caja has, sends it to the client, and can take it back with a reason", async () => {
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

describe("Caja", () => {
  const setup = (more, answer = { problem: "" }) => {
    const spies = { onCollect: vi.fn(async () => answer), onUploadReceipt: vi.fn(async () => ({ receipt: { fileId: "r2", storedUrl: "r2://files/resto.png" } })), onAction: vi.fn(), onBack: vi.fn() };
    render(<CollectInvoicePage invoice={{ ...invoice, ...more }} menu={[]} busy={false} {...spies} />);
    return spies;
  };

  const code = () => screen.getByRole("textbox", { name: "Código de facturación" });

  it("registers what a client pays in the shop, with nothing chosen beforehand, and authorises with one button", async () => {
    const { onCollect } = setup();
    expect(button("Registrar pago y autorizar")).toBeDisabled();
    await press("Una parte");
    write(screen.getByRole("textbox", { name: "Monto recibido" }), "4000");
    await press("Efectivo");
    expect(button("Registrar pago y autorizar")).toBeDisabled();
    write(code(), " B-77 ");
    await press("Registrar pago y autorizar");
    expect(onCollect).toHaveBeenCalledWith(expect.objectContaining({ mode: "partial", amount: 4000, method: "cash", code: "B-77", receiptId: null }));
  });

  it("confirms what a client says to have paid by WhatsApp, with the code", async () => {
    const { onCollect } = setup({ client_location: "whatsapp", payment_plan: "partial", planned_amount: 4000, receipt_file_id: "r1" });
    expect(screen.getByRole("textbox", { name: "Monto recibido" })).toHaveValue("4,000");
    expect(button("Confirmar pago y autorizar")).toBeDisabled();
    write(code(), "B-77");
    await press("Confirmar pago y autorizar");
    expect(onCollect).toHaveBeenCalledWith(expect.objectContaining({ mode: "partial", amount: 4000, method: "transfer", code: "B-77" }));
  });

  it("asks for the photo when the rest is transferred, and not for the code again", async () => {
    const { onCollect } = setup({ client_location: "whatsapp", status: "partial", paid: 4000, balance: 6000, billing_code: "B-77" });
    expect(screen.queryByRole("textbox", { name: "Código de facturación" })).not.toBeInTheDocument();
    await press("Todo");
    await press("Transferencia");
    expect(button("Registrar pago")).toBeDisabled();
    await paste();
    await press("Registrar pago");
    expect(onCollect).toHaveBeenCalledWith(expect.objectContaining({ mode: "full", method: "transfer", receiptId: "r2" }));
  });

  it("does not collect the rest of one without code until it is added", async () => {
    const { onAction } = setup({ status: "partial", paid: 4000, balance: 6000, billing_code: null });
    await press("Todo");
    await press("Efectivo");
    expect(button("Registrar pago")).toBeDisabled();
    await press("Agregar código");
    expect(onAction).toHaveBeenCalledWith(expect.objectContaining({ key: "code" }), expect.anything());
  });

  it("does not collect the order that is blocked", () => {
    setup({ order: { ...invoice.order, operational_status: "blocked" } });
    expect(screen.getByText("La orden está bloqueada.")).toBeInTheDocument();
    expect(button("Registrar pago y autorizar")).toBeDisabled();
  });

  it("says why it was not saved and keeps the payment", async () => {
    setup({}, { problem: "Revisa tu conexión." });
    await press("Todo");
    await press("Efectivo");
    write(code(), "B-77");
    await press("Registrar pago y autorizar");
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
    expect(button("Registrar pago y autorizar")).toBeEnabled();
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
    await press("Registrar pago y autorizar");
    expect(within(screen.getByRole("region", { name: "Siguiente paso" })).getByRole("alert")).toBeInTheDocument();
    mocks.service.collectInvoice.mockResolvedValue({ data: invoice, error: null });
    await press("Registrar pago y autorizar");
    expect(onMessage).toHaveBeenCalledExactlyOnceWith("Factura F-1001 autorizada");
    expect(button("Guardando…")).toBeDisabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("the day of Caja", () => {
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

  it("asks before it changes the way everybody works", async () => {
    const onMessage = await open();
    await press("Encender");
    expect(mocks.service.setInvoiceFlow).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Encender" })); });
    expect(mocks.service.setInvoiceFlow).toHaveBeenCalledWith(true);
    expect(mocks.list.refresh).toHaveBeenCalled();
    expect(onMessage).toHaveBeenCalledWith("success", "Desde ahora se trabaja con facturas.");
  });

  it("offers the switch of Control only while there are invoices", async () => {
    await open();
    expect(screen.queryByRole("heading", { name: "Control de facturación" })).not.toBeInTheDocument();
  });

  it("turns Control on, which only stops the invoices from now on", async () => {
    mocks.list.enabled = true;
    const onMessage = await open();
    await press("Encender");
    expect(screen.getByRole("dialog")).toHaveTextContent("Las que ya están en Caja se cobran como hasta hoy.");
    await act(async () => { fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Encender" })); });
    expect(mocks.service.setBillingControl).toHaveBeenCalledWith(true);
    expect(mocks.service.setInvoiceFlow).not.toHaveBeenCalled();
    expect(onMessage).toHaveBeenCalledWith("success", "Desde ahora las facturas pasan por Control.");
  });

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

describe("Control de facturación", () => {
  const waiting = { ...invoice, needs_review: true, order: { ...order, status: "in_Quote", designer_id: "monica", description: "Letrero de 4x8 para la puerta" } };
  const spies = () => ({ onClose: vi.fn(), onSaved: vi.fn(async () => true), onMessage: vi.fn() });
  const open = async (shown = waiting, props = {}) => {
    const all = { ...spies(), ...props };
    await act(async () => { render(<QuoteInvoices reviews list={mocks.list} isShown={false} open={shown} userId="carla" header={{ list: {}, page: {}, bell: null }} onOpen={vi.fn()} {...all} />); });
    return all;
  };
  const code = () => screen.getByRole("textbox", { name: /código/i });

  it("reads the invoice beside its order, and passes it to Caja only with its code", async () => {
    const { onClose, onMessage } = await open();
    expect(mocks.service.takeInvoiceReview).toHaveBeenCalledWith("f1", true);
    expect(screen.getByText("Letrero de 4x8 para la puerta")).toBeInTheDocument();
    expect(button("Pasar a Caja")).toBeDisabled();
    write(code(), " B-88 ");
    await press("Pasar a Caja");
    expect(mocks.service.reviewInvoice).toHaveBeenCalledWith(waiting, "B-88");
    expect(mocks.service.collectInvoice).toBeUndefined();
    expect(onMessage).toHaveBeenCalledWith("Factura F-1001 pasó a Caja");
    expect(onClose).toHaveBeenCalled();
  });

  it("stays open and says why when the code could not be saved", async () => {
    mocks.service.reviewInvoice.mockResolvedValue({ error: { message: "INVOICE_STALE" } });
    const { onClose } = await open();
    write(code(), "B-88");
    await press("Pasar a Caja");
    expect(screen.getByText(/Alguien cambió esta factura antes que tú/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("says who else has it open", async () => {
    await open({ ...waiting, reviewing_by: "luisa", reviewing_by_name: "Luisa Mota" });
    expect(screen.getByText(/Luisa Mota tiene abierta esta factura/)).toBeInTheDocument();
  });

  it("sends back to Diseño what is wrong, with the reason", async () => {
    mocks.service.returnInvoice = vi.fn(async () => ({ error: null }));
    await open();
    await press(/^Más/);
    await act(async () => { fireEvent.click(screen.getByRole("menuitem", { name: "Devolver a Diseño" })); });
    await press("El precio no es el correcto");
    await act(async () => { fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Devolver a Diseño" })); });
    expect(mocks.service.returnInvoice).toHaveBeenCalledWith(waiting, "El precio no es el correcto");
  });

  it("only reads what already went on to Caja", async () => {
    await open({ ...waiting, needs_review: false, billing_code: "B-88" });
    expect(screen.queryByRole("button", { name: /Cobrar|Confirmar|Registrar|Pasar a Caja/ })).not.toBeInTheDocument();
  });
});
