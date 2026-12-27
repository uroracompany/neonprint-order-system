// Work of an invented person ("yo") for the tests of Producción.
export const ORDER_ID = "7f3a2c1b-0000-4000-8000-000000000001";
export const NOW = new Date("2026-12-26T16:00:00Z");
export const PRINTERS = [
  { id: "e1", name: "Impresora 1", print_type: "estandar", is_active: true },
  { id: "e2", name: "Impresora 2", print_type: "estandar", is_active: true },
  { id: "r1", name: "Roland", print_type: "roland", is_active: true },
];
export const DTF_PRINTERS = [
  { id: "s1", name: "Impresora de stickers", print_type: "sticker", is_active: true },
  { id: "t1", name: "Impresora textil", print_type: "textil", is_active: true },
  { id: "u1", name: "DTF UV", print_type: "uv", is_active: true },
];
export const DTF = { code: "dtf", label: "DTF", leaderId: null, isRoom: false, printers: DTF_PRINTERS };
export const ROOM = { code: "ploteo", label: "Ploteo", leaderId: "yo", isRoom: true, printers: PRINTERS };

export const makeWorkFile = (id, row = {}) => ({
  id,
  order_id: ORDER_ID,
  url: `r2://order-docs/orders/${ORDER_ID}/${id}.png`,
  filename: `${id}.png`,
  public_label: id,
  production_area_code: "dtf",
  print_type: "textil",
  printer_id: null,
  machine_started_at: null,
  status: "in_production",
  assigned_to: "yo",
  completed_at: null,
  created_at: "2026-12-26T12:00:00Z",
  updated_at: "2026-12-26T12:00:00Z",
  order_file_id: `of-${id}`,
  material_names: [],
  design_asset_role: "internal_deliverable",
  ...row,
});

export const makeWorkOrder = (order = {}, files = [makeWorkFile("Logo")]) => {
  const id = order.id || ORDER_ID;
  return {
    id,
    client_name: "Liga Norte",
    client_contact: "8095550142",
    description: "24 camisetas blancas",
    status: "in_Production",
    payment_status: "pagado",
    order_type: "orden normal",
    delivery_date: "2026-12-28",
    created_at: "2026-12-26T12:00:00Z",
    updated_at: "2026-12-26T12:00:00Z",
    seller_id: "carla",
    designer_id: "monica",
    created_by: "carla",
    operational_status: "active",
    ...order,
    order_production_files: files.map((file) => ({ ...file, order_id: id })),
  };
};
