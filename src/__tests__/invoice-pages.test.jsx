// The screens of an invoice: whoever writes it, Caja and Administración.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ service: {}, list: null }));
vi.mock("../../supabaseClient", () => ({ supabase: {} }));
vi.mock("../services/invoicesService", async (original) => {
  const { getInvoiceError, isInvoiceStale } = await original();
  const call = (name) => (...args) => mocks.service[name](...args);
  return { getInvoiceError, isInvoiceStale, ...Object.fromEntries(["saveInvoice", "voidInvoice", "readInvoice", "uploadReceipt", "collectInvoice", "returnInvoice", "setInvoiceFlow", "readLastFlowChange"].map((name) => [name, call(name)])) };
});
vi.mock("../hooks/useInvoiceList", () => ({
  useInvoiceList: () => mocks.list,
  useListedInvoice: (list, id) => list.all.find((invoice) => invoice.id === id) || null,
}));
vi.mock("../components/invoices/InvoiceBoard", () => ({
  default: ({ list, onAction }) => list.all.map((invoice) => <button key={invoice.id} type="button" onClick={() => onAction({ key: "view" }, invoice)}>{`abrir ${invoice.code}`}</button>),
}));

import AdminInvoicesModule from "../components/admin-invoices/AdminInvoicesModule";
import OrderInvoice from "../components/invoices/OrderInvoice";
import CollectInvoicePage from "../components/quote/CollectInvoicePage";

const order = { id: "9f3a409f-1111-4111-8111-111111111111", status: "in_Design", client_id: "c1", client_name: "Boutique Lía", client_contact: "8095550111", updated_at: "v1" };
const invoice = {
  id: "f1", version: 3, order_id: order.id, code: "F-1001", status: "sent", owner_id: "monica", owner_name: "Mónica Pérez", client_id: "c1", client_name: "Boutique Lía", client_phone: "8095550111",
  total: 10000, paid: 0, balance: 10000, discount: 0, payment_plan: "partial", planned_amount: 4000, client_location: "shop",
  items: [{ position: 1, description: "Letrero", quantity: 1, unit_price: 10000, amount: 10000 }], payments: [], order: { ...order, status: "in_Quote" }, sent_at: "2026-12-25T18:00:00Z",
};
const button = (name) => screen.getByRole("button", { name });
const press = (name) => act(async () => { fireEvent.click(button(name)); });
const write = (field, value) => fireEvent.change(field, { target: { value } });

beforeEach(() => {
  mocks.service = {
    saveInvoice: vi.fn(async () => ({ data: { ...invoice }, error: null })),
    voidInvoice: vi.fn(async () => ({ error: null })),
    readInvoice: vi.fn(async () => ({ data: invoice, error: null })),
    setInvoiceFlow: vi.fn(async () => ({ data: true, error: null })),
    readLastFlowChange: vi.fn(async () => ({ data: null })),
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
    expect(onMessage).toHaveBeenCalledWith("Factura F-1001 enviada a Caja");
    expect(onBack).toHaveBeenCalled();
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
    const spies = { onCollect: vi.fn(async () => answer), onAction: vi.fn(), onBack: vi.fn() };
    render(<CollectInvoicePage invoice={{ ...invoice, ...more }} menu={[]} busy={false} {...spies} />);
    return spies;
  };

  it("registers what was agreed and authorises with one button", async () => {
    const { onCollect } = setup();
    expect(screen.getByRole("textbox", { name: /Monto/i })).toHaveValue("4,000");
    await press("Transferencia");
    await press("Registrar pago y autorizar");
    expect(onCollect).toHaveBeenCalledWith(expect.objectContaining({ mode: "partial", amount: 4000, method: "transfer" }));
  });

  it("does not collect without an amount", () => {
    setup();
    write(screen.getByRole("textbox", { name: /Monto/i }), "");
    expect(button("Registrar pago y autorizar")).toBeDisabled();
  });

  it("does not collect the order that is blocked", () => {
    setup({ order: { ...invoice.order, operational_status: "blocked" } });
    expect(screen.getByText("La orden está bloqueada.")).toBeInTheDocument();
    expect(button("Registrar pago y autorizar")).toBeDisabled();
  });

  it("says why it was not saved and keeps the payment", async () => {
    setup({}, { problem: "Revisa tu conexión." });
    await press("Registrar pago y autorizar");
    expect(await screen.findByText("Revisa tu conexión.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Monto/i })).toHaveValue("4,000");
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
});
