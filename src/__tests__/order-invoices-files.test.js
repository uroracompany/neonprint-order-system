import { beforeEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient }));

import { authorizeOrderAssetWrite, handleResolveOrderAssetDownload } from "../../server/storage-gateway.js";

const ORDER = { id: "11111111-1111-4111-8111-111111111111", designer_id: "ana", seller_id: "luis", created_by: "luis", payment_status: "Pending_Payment", order_design_type: "INTERNAL_DESING", operational_status: "active" };
const inDesign = { ...ORDER, status: "in_Design" };
const inCaja = { ...ORDER, status: "in_Quote" };
const external = { ...ORDER, status: "Pending", order_design_type: "EXTERNAL_DESING", designer_id: null };

const answer = (data, error = null) => {
  const query = { data, error };
  ["select", "eq", "is", "in", "limit"].forEach((name) => { query[name] = vi.fn(() => query); });
  query.single = query.maybeSingle = async () => ({ data: Array.isArray(data) ? data[0] : data, error });
  query.then = (resolve) => Promise.resolve({ data, error }).then(resolve);
  return query;
};
// `enabled`: the switch of Administración. `invoices`: the ones of the order in Caja; an error stands for a database without them.
const makeDatabase = ({ enabled = true, invoices = [{ id: "f1" }], missing = false, tables = {} } = {}) => {
  const error = missing ? { message: "relation does not exist" } : null;
  return {
    rpc: vi.fn(async () => ({ data: missing ? null : enabled, error })),
    from: vi.fn((table) => (table === "order_invoices" ? answer(missing ? null : invoices, error) : answer(tables[table] ?? null))),
  };
};
const write = (order, role, userId, category, database = makeDatabase()) =>
  authorizeOrderAssetWrite({ supabaseAdmin: database, order, role, userId, category, action: "initiate" });

describe("files of an order with an invoice", () => {
  it("lets whoever carries the order bring the receipt of the client", async () => {
    expect(await write(inDesign, "designer", "ana", "payment")).toBeNull();
    expect(await write(external, "seller", "luis", "payment")).toBeNull();
  });

  it("refuses the receipt of anyone else, in another stage, already paid or with the switch off", async () => {
    const refused = [
      [inDesign, "designer", "otro"],
      [inDesign, "seller", "otro"],
      [inCaja, "designer", "ana"],
      [external, "seller", "otro"],
      [{ ...inDesign, payment_status: "pagado" }, "designer", "ana"],
      [{ ...inDesign, is_archived: true }, "designer", "ana"],
      [{ ...inDesign, operational_status: "blocked" }, "designer", "ana"],
      [inDesign, "designer", "ana", makeDatabase({ enabled: false })],
      [inDesign, "designer", "ana", makeDatabase({ missing: true })],
    ];
    for (const [order, role, userId, database] of refused) {
      expect((await write(order, role, userId, "payment", database))?.status).toBe(403);
    }
  });

  it("lets whoever attends the client keep what they sent until the order is delivered, with or without invoices", async () => {
    const off = makeDatabase({ missing: true });
    for (const status of ["Pending", "in_Design", "in_Quote", "in_Production", "in_Completed"]) {
      expect(await write({ ...ORDER, status }, "seller", "luis", "payment", off)).toBeNull();
      expect(await write({ ...ORDER, status }, "semi_admin", "rosa", "payment", off)).toBeNull();
      expect(await write({ ...ORDER, status }, "admin", "jefa", "payment", off)).toBeNull();
    }
    for (const change of [{ status: "in_Delivered" }, { status: "cancelled" }, { status: "Pending", is_archived: true }, { status: "Pending", operational_status: "blocked" }]) {
      expect((await write({ ...ORDER, ...change }, "seller", "luis", "payment", off))?.status).toBe(403);
    }
    // A credit is paid after its order is over.
    expect(await write({ ...ORDER, status: "in_Delivered", is_archived: true }, "admin", "jefa", "payment")).toBeNull();
    expect((await write({ ...ORDER, status: "cancelled" }, "admin", "jefa", "payment"))?.status).toBe(403);
  });

  it("lets Producción show what is wrong with a file while it is making the order, and nothing else", async () => {
    for (const status of ["in_Production", "in_Termination"]) expect(await write({ ...ORDER, status }, "dtf_producer", "pedro", "reference")).toBeNull();
    for (const [change, category] of [[{ status: "in_Completed" }, "reference"], [{ status: "in_Production", is_archived: true }, "reference"], [{ status: "in_Production", operational_status: "blocked" }, "reference"], [{ status: "in_Production" }, "design"], [{ status: "in_Production" }, "payment"]]) {
      expect(await write({ ...ORDER, ...change }, "dtf_producer", "pedro", category)).not.toBeNull();
    }
  });

  it("lets any cashier bring the photo of the next payments, also of a closed order, only if there is an invoice", async () => {
    for (const order of [inCaja, { ...inCaja, status: "in_Production", payment_status: "parcial" }, { ...inCaja, status: "in_Delivered", payment_status: "credito", is_archived: true }]) {
      expect(await write(order, "quote", "julia", "payment")).toBeNull();
      expect((await write(order, "quote", "julia", "payment", makeDatabase({ invoices: [] })))?.status).toBe(403);
    }
    expect((await write({ ...inCaja, status: "cancelled" }, "quote", "julia", "payment"))?.status).toBe(403);
    expect((await write({ ...inCaja, operational_status: "blocked" }, "quote", "julia", "payment"))?.status).toBe(403);
    expect((await write(inCaja, "quote", "julia", "preview"))?.status).toBe(403);
  });

  it("lets its designer bring the voucher while Caja collects, only if there is an invoice", async () => {
    expect(await write(inCaja, "designer", "ana", "preview")).toBeNull();
    expect((await write(inCaja, "designer", "otro", "preview"))?.status).toBe(403);
    expect((await write(inCaja, "designer", "ana", "preview", makeDatabase({ invoices: [] })))?.status).toBe(403);
    expect((await write({ ...inCaja, status: "in_Production" }, "designer", "ana", "preview"))?.status).toBe(403);
  });

  it("does not ask about invoices when the rules of always already allow it", async () => {
    const database = makeDatabase();
    expect(await write(inDesign, "designer", "ana", "preview", database)).toBeNull();
    expect(database.rpc).not.toHaveBeenCalled();
    expect(database.from).not.toHaveBeenCalled();
  });

  describe("read by Caja", () => {
    beforeEach(() => createClient.mockReset());
    const read = async (options) => {
      const file = { id: "33333333-3333-4333-8333-333333333333", order_id: ORDER.id, provider: "supabase", bucket: "payment-invoice", object_key: `orders/${ORDER.id}/payment-1-recibo.png`, original_filename: "recibo.png", content_type: "image/png", category: "payment", status: "uploaded", deleted_at: null };
      const database = makeDatabase({ ...options, tables: { orders: inCaja, profiles: { id: "caja", role: "quote", employment_status: true }, order_files: [file] } });
      database.auth = { getUser: async () => ({ data: { user: { id: "caja" } }, error: null }) };
      database.storage = { from: () => ({ createSignedUrl: async (path) => ({ data: { signedUrl: `https://supabase.example/${path}` }, error: null }) }) };
      createClient.mockReturnValue(database);
      return handleResolveOrderAssetDownload({ assetId: file.id }, { authHeader: "Bearer token", SUPABASE_URL: "https://supabase.example", SUPABASE_SERVICE_ROLE_KEY: "clave" });
    };

    it("any cashier opens the files of an order whose invoice waits in Caja, and of no other", async () => {
      expect((await read()).status).toBe(200);
      expect((await read({ invoices: [] })).status).toBe(403);
      expect((await read({ missing: true })).status).toBe(403);
    });
  });
});
