// The express invoice (ADR 0013). What the database does is in supabase/tests/express_invoices.sql.
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), saveInvoice: vi.fn(), uploadReceipt: vi.fn(), uploadDesignFile: vi.fn(), saveOrderThumbnail: vi.fn(), team: {} }));
vi.mock("../../supabaseClient", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("../services/invoicesService", async (original) => ({ ...(await original()), findInvoiceWithCode: async () => ({ data: null, error: null }), saveInvoice: mocks.saveInvoice, uploadReceipt: mocks.uploadReceipt }));
vi.mock("../services/designerFilesService", () => ({ uploadDesignFile: mocks.uploadDesignFile }));
vi.mock("../utils/fileThumbnail", () => ({ createFileThumbnail: async () => "data:image/webp;base64,x" }));
vi.mock("../utils/orderFileThumbnails", () => ({ saveOrderThumbnail: mocks.saveOrderThumbnail }));
vi.mock("../hooks/useProductionTeam", () => ({ useProductionTeam: () => ({ team: mocks.team, reload: vi.fn() }) }));

import CollectExpressWindow from "../components/express/CollectExpressWindow";
import ExpressFilesWindow from "../components/express/ExpressFilesWindow";
import ExpressWindow from "../components/express/ExpressWindow";
import { useExpressOrders } from "../hooks/useExpressOrders";
import { ME, ORDER_ID, makeDesignerOrder, makeFile } from "../test-utils/designer-orders";
import { getDesignerPage, presentDesignerOrder } from "../utils/designerOrderView";
import { checkExpressDraft, describeExpress, describeExpressWork, getExpressPeople, getMissingExpressFiles, newExpressDraft, newExpressProduct, toExpressProducts } from "../utils/expressRules";
import { presentInvoice } from "../utils/invoiceView";

const TEAM = {
  status: "ready",
  areas: [{ code: "digital", role: "digital_producer" }, { code: "dtf", role: "dtf_producer" }, { code: "ploteo", role: "ploteo_producer", leaderId: "ramiro" }],
  producers: [
    { id: "pedro", name: "Pedro Gil", role: "digital_producer" },
    { id: "ana", name: "Ana Cruz", role: "dtf_producer" }, { id: "belkis", name: "Belkis Mora", role: "dtf_producer" },
    { id: "ramiro", name: "Ramiro Peña", role: "ploteo_producer" }, { id: "milka", name: "Milka Díaz", role: "ploteo_producer" },
  ],
};
const product = (more) => ({ ...newExpressProduct(), description: "Logo", price: "350", area: "digital", ...more });
const draftOf = (products, more) => ({ ...newExpressDraft({ id: "c1", name: "Boutique Lía" }), products, ...more });
const picture = (name) => new File(["x"], name, { type: "image/png" });

const EXPRESS = [{ name: "Logo", area: "dtf", type: "uv", person: "ana", file: null }, { name: "Banner", area: "ploteo", type: "estandar", person: "ramiro", file: null }];
const orderOf = (more, files = []) => makeDesignerOrder({ status: "in_Quote", preview_image: null, express: EXPRESS, ...more }, files);
const invoice = {
  id: "f1", order_id: ORDER_ID, code: "F-1001", status: "sent", owner_id: ME, owner_name: "Mónica Pérez", client_id: "c1", client_name: "Boutique Lía", client_phone: "8095550111",
  total: 2750, paid: 0, balance: 2750, discount: 0, payment_plan: "full", planned_amount: null, client_location: "shop", payments: [], sent_at: "2026-12-25T18:00:00Z",
  items: [{ position: 1, description: "Logo", quantity: 1, unit_price: 350, amount: 350 }, { position: 2, description: "Banner", quantity: 2, unit_price: 1200, amount: 2400 }],
  order: { id: ORDER_ID, status: "in_Quote", express: EXPRESS, is_ready: false },
};

const button = (name) => screen.getByRole("button", { name });
const press = (name) => act(async () => { fireEvent.click(button(name)); });
const write = (name, value) => fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.team = TEAM;
});

describe("what an express invoice asks for", () => {
  it("says the first thing that is missing, and of which product", () => {
    const problemOf = (...args) => checkExpressDraft(draftOf(...args), TEAM).problem;
    expect(problemOf([newExpressProduct()])).toBe("Escribe qué se va a hacer");
    expect(problemOf([product({ area: "" })])).toBe("Elige el departamento");
    expect(problemOf([product({ area: "dtf" })])).toBe("Elige el tipo");
    expect(problemOf([product({ area: "dtf", type: "uv" })])).toBe("Elige quién lo hace");
    expect(problemOf([product({ price: "" })])).toBe("Falta el precio");
    expect(problemOf([product(), product({ area: "" })])).toBe("Producto 2: elige el departamento");
    expect(problemOf([product()], { location: "whatsapp" })).toBe("Falta la foto del comprobante de pago");
    expect(checkExpressDraft(draftOf([product(), product({ price: "1,200", quantity: "2" })]), TEAM)).toEqual({ total: 2750, problem: "" });
  });

  it("asks who makes it only if somebody has to choose: neither with a leader nor twice in the same department", () => {
    const first = product({ area: "dtf" });
    const second = product({ area: "dtf" });
    expect(getExpressPeople(first, [first, second], TEAM).map(({ id }) => id)).toEqual(["ana", "belkis"]);
    expect(getExpressPeople(second, [first, second], TEAM)).toEqual([]);
    for (const area of ["digital", "ploteo", ""]) {
      const one = product({ area });
      expect(getExpressPeople(one, [one], TEAM)).toEqual([]);
    }
  });

  it("sends numbers, and tells in words what it is", () => {
    const draft = draftOf([product({ description: " Logo ", area: "dtf", type: "uv", personId: "ana" }), product({ description: "Banner", quantity: "2", price: "1,200", area: "ploteo", type: "roland" })]);
    expect(toExpressProducts(draft)).toEqual([
      { description: "Logo", quantity: 1, unit_price: 350, area: "dtf", type: "uv", person: "ana" },
      { description: "Banner", quantity: 2, unit_price: 1200, area: "ploteo", type: "roland", person: null },
    ]);
    expect(describeExpressWork(draft)).toBe("Logo\n2 x Banner");
    expect(describeExpressWork(draftOf([product({ description: "50 volantes", quantity: "50" }), product({ description: "500 volantes", quantity: "50" })]))).toBe("50 volantes\n50 x 500 volantes");
    expect(describeExpress(toExpressProducts(draft).map(({ area, type }) => ({ area, type })))).toBe("DTF UV y Ploteo Roland");
  });
});

describe("the order of an express invoice", () => {
  const positions = (order) => getMissingExpressFiles(order).map(({ position }) => position);

  it("knows which product has no file yet", () => {
    expect(positions(orderOf())).toEqual([0, 1]);
    expect(positions(orderOf({ express: [{ ...EXPRESS[0], file: "pf-logo.png" }, EXPRESS[1]] }, [makeFile("logo.png")]))).toEqual([1]);
    expect(positions(orderOf({}, [makeFile("a.png"), makeFile("b.png")]))).toEqual([]);
    expect(positions(orderOf({ status: "in_Production" }))).toEqual([]);
    expect(positions(makeDesignerOrder({ status: "in_Quote" }))).toEqual([]);
  });

  it("asks Diseño for the file while Caja has it, and waits while it uploads", () => {
    const view = presentDesignerOrder(orderOf(), { actorId: ME, invoice });
    expect(view.notice).toBe("En Caja. Falta el archivo");
    expect(view.primary).toMatchObject({ key: "express_file", label: "Subir archivo" });
    expect(presentDesignerOrder(orderOf(), { actorId: ME, invoice: { ...invoice, status: "paid" } }).notice).toBe("Ya pagó. Sube el archivo y pasa a Producción");
    expect(presentDesignerOrder(orderOf(), { actorId: ME, invoice, fileUpload: "uploading" })).toMatchObject({ notice: "Subiendo su archivo…", primary: { disabled: true } });
  });

  it("only waits for the payment once it has its files, without asking for the voucher", () => {
    const order = orderOf({}, [makeFile("a.png"), makeFile("b.png")]);
    const view = presentDesignerOrder(order, { actorId: ME, invoice });
    expect(view.notice).toBe("Espera su pago en Caja");
    expect(view.primary).toMatchObject({ disabled: true, reason: "Pasa sola a Producción cuando Caja la cobre" });
    expect(getDesignerPage(view, { actorId: ME }).checks.map(({ key }) => key)).not.toContain("voucher");
  });

  it("is collected in the list by Caja, which reads what it is", () => {
    expect(presentInvoice(invoice, { collects: true })).toMatchObject({ primary: { key: "collect", label: "Cobrar" }, notice: "DTF UV y Ploteo Estándar. La envió Mónica Pérez" });
    expect(presentInvoice({ ...invoice, status: "partial", paid: 100, balance: 2650 }, { collects: true }).primary.key).toBe("view");
  });
});

describe("window of the express invoice", () => {
  const clients = [{ id: "c1", name: "Boutique Lía", phone: "8095550111" }];
  const open = (more) => {
    const calls = { onCreate: vi.fn(async () => ({})), onFull: vi.fn(), onClose: vi.fn(), ...more };
    render(<ExpressWindow userId={ME} clients={clients} recentClientIds={[]} onClientSearch={vi.fn()} onClientSaved={vi.fn()} {...calls} />);
    fireEvent.click(button(/Boutique Lía/));
    return calls;
  };
  const writeFirst = () => {
    write("Producto", "Logo");
    fireEvent.click(button("DTF"));
    fireEvent.click(button("UV"));
    fireEvent.click(button("Ana Cruz"));
    write("Precio", "350");
  };

  it("makes two products of two departments, and no more than two", async () => {
    const { onCreate } = open();
    expect(button("Enviar a Caja")).toBeDisabled();
    writeFirst();
    await press("Agregar otro producto");
    expect(screen.queryByRole("button", { name: "Agregar otro producto" })).not.toBeInTheDocument();
    write("Producto 2", "Banner");
    fireEvent.click(button("Ploteo"));
    fireEvent.click(button("Estándar"));
    write("Precio", "1200");
    expect(button("Editar el producto 1")).toHaveTextContent("DTF UV");
    await press("Enviar a Caja");
    const [orderId, draft] = onCreate.mock.calls[0];
    expect(orderId).toMatch(/^[0-9a-f-]{36}$/);
    expect(draft.products.map(({ area, type, personId }) => [area, type, personId])).toEqual([["dtf", "uv", "ana"], ["ploteo", "estandar", ""]]);
  });

  it("tries again with the same order, and with another one if something changed", async () => {
    const { onCreate } = open({ onCreate: vi.fn(async () => ({ problem: "No hay conexión." })) });
    writeFirst();
    await press("Enviar a Caja");
    expect(screen.getByText("No hay conexión.")).toBeInTheDocument();
    await press("Enviar a Caja");
    write("Precio", "400");
    await press("Enviar a Caja");
    const [first, second, third] = onCreate.mock.calls.map(([orderId]) => orderId);
    expect(second).toBe(first);
    expect(third).not.toBe(first);
  });

  it("goes on as a normal order when it grows, and lets a product be taken away", async () => {
    const { onFull } = open();
    writeFirst();
    await press("Agregar otro producto");
    await press("Hacer una orden normal");
    expect(onFull.mock.calls[0][0].client.id).toBe("c1");
    await press("Quitar el producto 2");
    expect(screen.getByRole("textbox", { name: "Producto" })).toHaveValue("Logo");
  });
});

describe("collecting it and uploading its files", () => {
  it("is always collected whole, with its code and how it was paid", async () => {
    const onCollect = vi.fn(async () => ({ problem: "La factura cambió." }));
    render(<CollectExpressWindow invoice={invoice} onClose={vi.fn()} onCollect={onCollect} onReturn={vi.fn()} onOpen={vi.fn()} />);
    const collect = button("Cobrar RD$ 2,750");
    write("Código de facturación", " B-9001 ");
    expect(collect).toBeDisabled();
    fireEvent.click(button("Efectivo"));
    await act(async () => { fireEvent.submit(collect.form); });
    expect(onCollect).toHaveBeenCalledExactlyOnceWith({ mode: "full", amount: 2750, method: "cash", code: "B-9001" });
    expect(screen.getByText("La factura cambió.")).toBeInTheDocument();
  });

  it("saves only the files that were chosen", async () => {
    const onSave = vi.fn();
    render(<ExpressFilesWindow order={orderOf()} missing={getMissingExpressFiles(orderOf())} onClose={vi.fn()} onSave={onSave} />);
    expect(button("Guardar archivo")).toBeDisabled();
    const file = picture("banner.png");
    const [, second] = screen.getByRole("dialog").querySelectorAll("input[type=file]");
    await act(async () => { fireEvent.change(second, { target: { files: [file] } }); });
    await press("Guardar archivo");
    expect(onSave).toHaveBeenCalledWith([{ position: 1, file }]);
  });
});

describe("making it", () => {
  let express;
  const onMessage = vi.fn();
  const onChanged = vi.fn(async () => true);
  const start = () => { express = renderHook(() => useExpressOrders({ onChanged, onMessage }), { wrapper: MemoryRouter }).result; };
  const create = (draft) => act(async () => express.current.create(ORDER_ID, draft));

  beforeEach(() => {
    mocks.uploadDesignFile.mockResolvedValue({ fileId: "of-1" });
    mocks.rpc.mockImplementation(async (name) => ({ data: name === "create_express_order" ? { ...invoice, status: "sent" } : false, error: null }));
  });

  it("makes the order in one call and uploads its file afterwards, the picture after the file", async () => {
    start();
    expect(await create(draftOf([product({ file: picture("logo.png") }), product()]))).toEqual({});
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual(["create_express_order", "attach_express_file"]);
    expect(mocks.rpc.mock.calls[1][1]).toEqual({ p_order_id: ORDER_ID, p_position: 0, p_order_file_id: "of-1" });
    expect(mocks.saveOrderThumbnail.mock.invocationCallOrder[0]).toBeGreaterThan(mocks.rpc.mock.invocationCallOrder[1]);
    expect(onMessage).toHaveBeenCalledExactlyOnceWith("Factura F-1001 enviada a Caja");
    expect(express.current.uploads).toEqual({});
  });

  it("sends the one paid by WhatsApp with its photo, and says where the order is if it could not", async () => {
    start();
    const draft = draftOf([product()], { location: "whatsapp", receipt: picture("pago.png") });
    mocks.uploadReceipt.mockResolvedValueOnce({ receipt: { fileId: "r1" } });
    mocks.saveInvoice.mockResolvedValueOnce({ data: invoice, error: null });
    await create(draft);
    expect(mocks.saveInvoice.mock.calls[0][0]).toMatchObject({ send: true, input: { client_location: "whatsapp", receipt_file_id: "r1", payment_plan: "full" } });

    mocks.uploadReceipt.mockResolvedValueOnce({ problem: "La foto no se pudo subir." });
    expect(await create(draft)).toEqual({});
    expect(onMessage).toHaveBeenLastCalledWith("La orden quedó guardada en Diseño, pero su factura no se envió: La foto no se pudo subir.", "error");
  });

  it("makes nothing if the database says no", async () => {
    start();
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "Elige el departamento de cada producto." } });
    expect((await create(draftOf([product({ file: picture("logo.png") })]))).problem).toContain("Elige el departamento");
    expect(mocks.uploadDesignFile).not.toHaveBeenCalled();
  });

  it("says that the order went to Producción with its last file, or that a file has to be uploaded again", async () => {
    start();
    mocks.rpc.mockResolvedValueOnce({ data: true, error: null });
    await act(async () => express.current.upload(ORDER_ID, [{ position: 0, file: picture("logo.png") }]));
    expect(onMessage).toHaveBeenLastCalledWith("Archivo guardado. La orden pasó a Producción");
    mocks.uploadDesignFile.mockRejectedValueOnce(new Error("Failed to fetch"));
    await act(async () => express.current.upload(ORDER_ID, [{ position: 0, file: picture("logo.png") }]));
    expect(onMessage.mock.lastCall[1]).toBe("error");
    expect(express.current.uploads).toEqual({ [ORDER_ID]: "failed" });
  });
});

describe("migration of the express invoices", () => {
  const NAME = "20261226200000_express_invoices.sql";
  const migration = readFileSync(resolve("supabase/migrations", NAME), "utf8");
  const reverse = readFileSync(resolve("supabase/rollback", NAME), "utf8");
  const names = [...migration.matchAll(/^create (?:or replace )?function ((?:public|private)\.\w+)\(/gm)].map((match) => match[1]);

  it("loses nothing that is saved", () => {
    expect(migration).not.toMatch(/\bdrop (table|column)\b|\btruncate\b|\bdelete from public\.(?!order_production_assignments)/i);
  });

  it("fixes the search_path of every function, and closes its commands to who has not signed in", () => {
    names.forEach((name) => {
      const start = migration.search(new RegExp(`function ${name.replace(".", "\\.")}\\(`));
      expect(migration.slice(start, migration.indexOf("as $$", start)), name).toContain("set search_path = ''");
    });
    ["create_express_order", "attach_express_file"].forEach((name) => expect(migration).toMatch(new RegExp(`revoke [^;]*${name}[^;]*from [^;]*anon`)));
  });

  it("has a reverse step for everything it added", () => {
    names.forEach((name) => expect(reverse, name).toContain(name));
    expect(reverse).toMatch(/drop column (if exists )?express/);
  });
});
