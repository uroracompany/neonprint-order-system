// Orders of an invented designer ("yo") for the tests of Diseño.
export const ME = "yo";
export const ORDER_ID = "9f3a21b0-1111-4111-8111-111111111111";
export const TEAM = {
  status: "ready",
  areas: [
    { code: "digital", label: "Gran formato", role: "digital_producer" },
    { code: "dtf", label: "DTF textil", role: "dtf_producer" },
  ],
  producers: [
    { id: "ana", name: "Ana Gil", role: "digital_producer" },
    { id: "luis", name: "Luis Cruz", role: "digital_producer" },
    { id: "pedro", name: "Pedro Solano", role: "dtf_producer" },
  ],
};

// `row`: what Producción knows of the file; null when it never became part of the order. `record`: the storage record.
export function makeFile(name, row = {}, record = {}) {
  const key = `orders/${ORDER_ID}/${name}`;
  return {
    orderFile: { id: `of-${name}`, order_id: ORDER_ID, provider: "r2", bucket: "order-docs", object_key: key, original_filename: name, size_bytes: 1000, category: "design", status: "uploaded", deleted_at: null, ...record },
    productionFile: row && { id: `pf-${name}`, order_id: ORDER_ID, order_file_id: `of-${name}`, url: `r2://order-docs/${key}`, filename: name, public_label: "Banner", production_area_code: "digital", design_asset_role: "internal_deliverable", ...row },
  };
}

// An order that is ready for Control de caja, unless `order` or `files` say otherwise.
export const makeDesignerOrder = (order = {}, files = [makeFile("banner.png")]) => ({
  id: ORDER_ID,
  client_id: "c1",
  client_name: "Café Aurora",
  client_contact: "8095550112",
  order_type: "normal",
  created_at: "2026-12-23T12:00:00.000Z",
  updated_at: "2026-12-23T12:00:00.000Z",
  description: "Letrero para la entrada",
  delivery_date: null,
  status: "in_Design",
  payment_status: "Pending_Payment",
  order_design_type: "INTERNAL_DESING",
  operational_status: "active",
  preview_image: "r2://order-previews/voucher.png",
  reference_images: [],
  order_file_url: null,
  designer_id: ME,
  seller_id: "ventas",
  created_by: "ventas",
  tracking_token: "token",
  order_files: files.map((file) => ({ ...file.orderFile, order_id: order.id || ORDER_ID })),
  order_production_files: files.filter((file) => file.productionFile).map((file) => ({ ...file.productionFile, order_id: order.id || ORDER_ID })),
  order_production_assignments: [{ production_area_code: "digital", assigned_to: "ana" }],
  ...order,
});
