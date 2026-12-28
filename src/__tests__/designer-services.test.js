import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, maybeSingle, uploadOrderAsset } = vi.hoisted(() => ({ rpc: vi.fn(), maybeSingle: vi.fn(), uploadOrderAsset: vi.fn() }));
vi.mock("../../supabaseClient", () => {
  const query = { select: () => query, eq: () => query, maybeSingle };
  // Without insert, update or delete: every change of an order goes through a database function.
  return { supabase: { supabaseUrl: "https://proyecto.example", rpc, from: () => query } };
});
vi.mock("../utils/uploadOrderAsset", async (original) => ({ ...await original(), uploadOrderAsset }));

import {
  createDesignerOrder,
  returnOrderToCashier,
  returnOrderToSales,
  sendOrderToProduction,
  sendOrderToQuote,
  updateDesignerOrder,
  uploadNewOrderVoucher,
  uploadVoucher,
} from "../services/designerOrdersService";
import { attachDesignFile, configureDesignFile, removeDesignFile, replaceDesignFile, uploadDesignFile } from "../services/designerFilesService";
import { describeOrderFormGaps, getDeliveryProblem, getOrderFormChanges, getOrderFormValues } from "../utils/designerOrderForm";
import {
  changeSettings,
  describeMissingSettings,
  getAreaSuggestion,
  getMissingSettings,
  getSavedSettings,
  suggestFileName,
} from "../utils/designerFileSettings";
import { ORDER_ID, TEAM, makeDesignerOrder, makeFile } from "../test-utils/designer-orders";

const order = makeDesignerOrder();
const image = new File(["x"], "foto.png", { type: "image/png" });
const STALE = { data: null, error: { message: "ORDER_STALE" } };

beforeEach(() => {
  vi.resetAllMocks();
  rpc.mockResolvedValue({ data: { id: ORDER_ID }, error: null });
  uploadOrderAsset.mockResolvedValue("r2://order-previews/nuevo.png");
});

describe("steps of an order in Diseño", () => {
  it("asks the database for each step, with the version that was read when it matters", async () => {
    await sendOrderToQuote(order, "caja");
    expect(rpc).toHaveBeenLastCalledWith("designer_send_order_to_quote_with_files", { p_order_id: ORDER_ID, p_quote_id: "caja" });
    await sendOrderToProduction(order, [{ area: "digital" }]);
    expect(rpc).toHaveBeenLastCalledWith("send_order_to_production", { p_order_id: ORDER_ID, p_area_assignments: [{ area: "digital" }] });
    await returnOrderToSales(order, "Falta el logo");
    expect(rpc).toHaveBeenLastCalledWith("designer_return_order_to_sales", { p_order_id: ORDER_ID, p_reason: "Falta el logo", p_expected_updated_at: order.updated_at });
    await returnOrderToCashier({ id: "h1" }, "Cambié el archivo");
    expect(rpc).toHaveBeenLastCalledWith("return_order_to_cashier", { p_handoff_id: "h1", p_correction_note: "Cambié el archivo" });
  });

  it("saves only what changed", async () => {
    await updateDesignerOrder(order, { description: "Otro" }, vi.fn());
    expect(rpc).toHaveBeenCalledExactlyOnceWith("designer_update_full_order", {
      p_order_id: ORDER_ID,
      p_expected_updated_at: order.updated_at,
      p_changes: { client_id: "c1", description: "Otro" },
      p_active_file_specs: [],
      p_new_production_files: [],
    });
  });

  it("saves over the new version when someone changed something else", async () => {
    rpc.mockResolvedValueOnce(STALE);
    const answer = await updateDesignerOrder(order, { description: "Otro" }, async () => ({ ...order, updated_at: "nueva", delivery_date: "2027-01-02" }));
    expect(answer.error).toBeNull();
    expect(rpc.mock.calls.map(([, args]) => args.p_expected_updated_at)).toEqual([order.updated_at, "nueva"]);
  });

  it("saves the Voucher in the order that went to Caja before the screen knew it", async () => {
    rpc.mockResolvedValueOnce(STALE);
    const answer = await updateDesignerOrder(order, { preview_image: "r2://order-previews/nuevo.png" }, async () => ({ ...order, updated_at: "nueva", status: "in_Quote" }));
    expect(answer.error).toBeNull();
    expect(rpc).toHaveBeenLastCalledWith("update_invoiced_order_work", {
      p_order_id: ORDER_ID, p_expected_updated_at: "nueva", p_changes: { preview_image: "r2://order-previews/nuevo.png" },
    });
  });

  it("keeps trying while files that upload together go on changing the order", async () => {
    rpc.mockResolvedValueOnce(STALE).mockResolvedValueOnce(STALE).mockResolvedValueOnce(STALE);
    let version = 0;
    const answer = await updateDesignerOrder(order, { description: "Otro" }, async () => ({ ...order, updated_at: `v${(version += 1)}` }));
    expect(answer.error).toBeNull();
    expect(rpc.mock.calls.map(([, args]) => args.p_expected_updated_at)).toEqual([order.updated_at, "v1", "v2", "v3"]);
    rpc.mockResolvedValue(STALE);
    expect((await updateDesignerOrder(order, { description: "Otro" }, async () => order)).error).toBe(STALE.error);
    expect(rpc).toHaveBeenCalledTimes(9);
  });

  it.each([
    ["changed the same thing", { ...order, updated_at: "nueva", description: "De otra persona" }],
    ["took the order away", null],
  ])("does not write over someone who %s", async (_name, fresh) => {
    rpc.mockResolvedValueOnce(STALE);
    const answer = await updateDesignerOrder(order, { description: "Otro" }, async () => fresh);
    expect(answer).toBe(STALE);
    expect(rpc).toHaveBeenCalledOnce();
  });

  it("does not try again after another error", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "otra" } });
    const reload = vi.fn();
    expect((await updateDesignerOrder(order, { description: "Otro" }, reload)).error.message).toBe("otra");
    expect(reload).not.toHaveBeenCalled();
  });

  it("keeps the voucher in the folder of its order", async () => {
    await uploadVoucher(ORDER_ID, image);
    expect(uploadOrderAsset).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      bucket: "order-previews", path: expect.stringContaining(`orders/${ORDER_ID}/preview/`),
    }));
    uploadOrderAsset.mockResolvedValue("");
    await expect(uploadVoucher(ORDER_ID, image)).rejects.toThrow("No se pudo registrar el Voucher.");
  });

  it("creates the order with the voucher that was waiting for it", async () => {
    const preorder = { provider: "r2", bucket: "order-previews", objectKey: "espera/v.png", token: "t" };
    uploadOrderAsset.mockResolvedValue({ preorder });
    const voucher = await uploadNewOrderVoucher(ORDER_ID, image);
    expect(uploadOrderAsset).toHaveBeenCalledWith(expect.objectContaining({ deferR2Binding: true }));
    expect(voucher).toEqual({ url: "r2://order-previews/espera/v.png", assets: [{ ...preorder, target: "preview" }] });

    const values = { client: { id: "c1", name: " Café Aurora ", phone: "" }, urgent: true, deliveryDate: "", description: " Letrero " };
    await createDesignerOrder({ orderId: ORDER_ID, values, voucher, userId: "yo" });
    const [name, args] = rpc.mock.calls[0];
    expect(name).toBe("designer_create_order_with_voucher");
    expect(args).toMatchObject({ p_idempotency_key: ORDER_ID, p_asset_refs: voucher.assets });
    expect(args.p_order).toMatchObject({
      id: ORDER_ID, client_name: "Café Aurora", client_contact: null, description: "Letrero", order_type: "orden 911",
      delivery_date: null, status: "in_Design", payment_status: "Pending_Payment", preview_image: voucher.url, created_by: "yo", seller_id: null,
    });
  });

  it("does not create an order without a voucher in the storage", async () => {
    uploadOrderAsset.mockResolvedValue({});
    await expect(uploadNewOrderVoucher(ORDER_ID, image)).rejects.toThrow("No se pudo preparar el Voucher");
  });
});

describe("files of an order", () => {
  const { productionFile: row, orderFile } = makeFile("banner.png");

  it("adds an uploaded file without a name, for the designer to write it", async () => {
    uploadOrderAsset.mockResolvedValue({ fileId: "f1" });
    expect(await uploadDesignFile(ORDER_ID, image)).toEqual({ fileId: "f1" });
    maybeSingle.mockResolvedValue({ data: { id: "p1", url: "r2://x" }, error: null });
    await attachDesignFile(ORDER_ID, "f1");
    expect(rpc.mock.calls[0]).toEqual(["designer_mutate_order_file", expect.objectContaining({ p_action: "add", p_order_file_id: "f1", p_public_label: "" })]);
    expect(rpc.mock.calls[1]).toEqual(["designer_configure_order_file", {
      p_order_id: ORDER_ID, p_file_id: "p1", p_expected_url: "r2://x", p_public_label: null, p_area_code: null, p_assigned_to: null, p_print_type: null,
    }]);
  });

  it("does not empty, on another try, a file that the first one did add", async () => {
    maybeSingle.mockResolvedValueOnce({ data: { id: "p1", url: "r2://x" }, error: null });
    await attachDesignFile(ORDER_ID, "f1", { isRetry: true });
    expect(rpc).not.toHaveBeenCalled();
    maybeSingle.mockResolvedValueOnce({ data: null, error: null }).mockResolvedValueOnce({ data: { id: "p1", url: "r2://x" }, error: null });
    await attachDesignFile(ORDER_ID, "f1", { isRetry: true });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("does not add a file that the storage could not register", async () => {
    uploadOrderAsset.mockResolvedValue({});
    await expect(uploadDesignFile(ORDER_ID, image)).rejects.toThrow("no se pudo registrar el archivo");
  });

  it("always names the version of the file it changes", async () => {
    const settings = { name: " Banner ", area: "ploteo", responsible: "ana", type: "roland" };
    await configureDesignFile(ORDER_ID, row, settings);
    expect(rpc).toHaveBeenLastCalledWith("designer_configure_order_file", expect.objectContaining({ p_expected_url: row.url, p_public_label: "Banner", p_area_code: "ploteo", p_assigned_to: "ana", p_print_type: "roland" }));
    await replaceDesignFile(ORDER_ID, row, "f2", settings);
    expect(rpc).toHaveBeenLastCalledWith("designer_mutate_order_file", expect.objectContaining({ p_action: "replace", p_file_id: row.id, p_order_file_id: "f2", p_expected_url: row.url }));
    await removeDesignFile(ORDER_ID, { url: row.url, productionFile: row, orderFile });
    expect(rpc).toHaveBeenLastCalledWith("designer_mutate_order_file", expect.objectContaining({ p_action: "remove", p_file_id: row.id, p_expected_url: row.url }));
  });

  it("discards by its storage record a file that never entered the order", async () => {
    await removeDesignFile(ORDER_ID, { url: row.url, productionFile: null, orderFile });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("designer_remove_unattached_order_file", { p_order_id: ORDER_ID, p_order_file_id: orderFile.id });
  });

  it("says when the database refuses a change", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "no" } });
    await expect(configureDesignFile(ORDER_ID, row, { name: "a", area: "", responsible: "", type: "" })).rejects.toEqual({ message: "no" });
  });
});

describe("form of an order", () => {
  it("sends only the fields that changed", () => {
    const values = getOrderFormValues(order);
    expect(getOrderFormChanges(order, { ...values, description: `${values.description} ` })).toEqual({});
    expect(getOrderFormChanges(order, { client: { id: "c2" }, urgent: true, deliveryDate: "2030-01-01", description: "Otro" }))
      .toEqual({ client_id: "c2", order_type: "orden 911", delivery_date: "2030-01-01", description: "Otro" });
  });

  it("says what is missing", () => {
    const empty = getOrderFormValues(null);
    expect(describeOrderFormGaps(empty, { hasVoucher: false })).toBe("Falta el cliente, el trabajo y el voucher");
    const client = { id: "c1" };
    expect(describeOrderFormGaps({ client, description: "x" }, { hasVoucher: true })).toBe("");
    // An order of Ventas without its work can be saved in parts; what it had cannot be erased.
    expect(describeOrderFormGaps({ client, description: "" }, { order: makeDesignerOrder({ description: null }) })).toBe("");
    expect(describeOrderFormGaps({ client, description: "" }, { order })).toBe("Falta el trabajo");
  });

  it("refuses a day that already passed, unless the order had it", () => {
    expect(getDeliveryProblem({ deliveryDate: "2020-01-01" }, null)).toContain("ya pasó");
    expect(getDeliveryProblem({ deliveryDate: "2020-01-01" }, makeDesignerOrder({ delivery_date: "2020-01-01" }))).toBe("");
    expect(getDeliveryProblem({ deliveryDate: "" }, null)).toBe("");
  });
});

describe("name, area and person of a file", () => {
  const EMPTY = { name: "", area: "", responsible: "", type: "" };
  const assignments = [{ production_area_code: "digital", assigned_to: "ana" }];

  it("keeps whoever already has the area in the order", () => {
    expect(changeSettings(EMPTY, "area", "digital", TEAM, assignments).responsible).toBe("ana");
    expect(changeSettings(EMPTY, "area", "digital", TEAM, []).responsible).toBe("");
  });

  it("chooses the only person of an area", () => {
    expect(changeSettings(EMPTY, "area", "dtf", TEAM, []).responsible).toBe("pedro");
  });

  it("asks again when the person no longer works in the area", () => {
    const saved = getSavedSettings({ public_label: "Banner", production_area_code: "digital" }, TEAM, [{ production_area_code: "digital", assigned_to: "ya-no-esta" }]);
    expect(saved).toEqual({ name: "Banner", area: "digital", responsible: "", type: "" });
    expect(describeMissingSettings(getMissingSettings(saved, TEAM))).toBe("Falta responsable");
    expect(describeMissingSettings(getMissingSettings(EMPTY, TEAM))).toBe("Falta nombre, área y responsable");
  });

  it("offers the area of a ready file to the ones without one", () => {
    const ready = { settings: { name: "A", area: "digital", responsible: "ana" }, missing: [], canEdit: true };
    const pending = { settings: EMPTY, missing: ["name", "area", "responsible"], canEdit: true };
    expect(getAreaSuggestion([ready, pending, pending], TEAM)).toMatchObject({
      pending: [pending, pending], settings: { area: "digital", responsible: "ana" }, label: "Sí, a todos",
      text: "Faltan 2 archivos por asignar. ¿También son de Gran formato, con Ana Gil?",
    });
    expect(getAreaSuggestion([ready], TEAM)).toBeNull();
    expect(getAreaSuggestion([pending], TEAM)).toBeNull();
    expect(getAreaSuggestion([ready, { ...pending, canEdit: false }], TEAM)).toBeNull();
  });

  it("proposes a name from the name of the file", () => {
    expect(suggestFileName("banner-frontal_final.pdf")).toBe("Banner frontal final");
  });
});
