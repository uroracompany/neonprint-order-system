// Orders and credits of an invented cashier ("yo") for the tests of Control de caja.
export const ME = "yo";
export const ORDER_ID = "9f3a21b0-1111-4111-8111-111111111111";

const file = (id, extra) => ({ id, url: `r2://order-docs/${id}.png`, filename: `${id}.png`, production_area_code: "digital", design_asset_role: "internal_deliverable", ...extra });
export const WITHOUT_AREA = file("f2", { production_area_code: null });

// An order that waits in Control de caja for its payment, with its files ready, unless `order` says otherwise.
export const makeQuoteOrder = (order = {}) => ({
  id: ORDER_ID,
  client_id: "c1",
  client_name: "Café Aurora",
  client_contact: "8095550112",
  order_type: "normal",
  created_at: "2026-12-23T12:00:00.000Z",
  updated_at: "v1",
  description: "Letrero para la entrada",
  delivery_date: "2026-12-29",
  status: "in_Quote",
  payment_status: "Pending_Payment",
  invoice_number: null,
  invoice_assignment_mode: "cashier",
  order_design_type: "INTERNAL_DESING",
  operational_status: "active",
  preview_image: "r2://order-previews/voucher.png",
  quote_id: ME,
  designer_id: "monica",
  seller_id: "carla",
  created_by: "carla",
  tracking_token: "token",
  order_production_files: [file("f1")],
  ...order,
});

export const AUTHORIZED = { production_authorized_at: "2026-12-24T12:00:00.000Z", production_authorized_by: ME };

// A row of the credits, as the database gives it.
export const makeCredit = (id, extra = {}) => ({
  id: `r-${id}`,
  order_id: `o-${id}`,
  client_id: "c1",
  status: "open",
  can_settle: true,
  invoice_number: `F-${id}`,
  issued_at: "2026-12-14T12:00:00.000Z",
  created_at: "2026-12-14T12:00:00.000Z",
  updated_at: `cobro-${id}`,
  client_context: { id: "c1", name: "Colegio San Andrés", phone: "8095550112" },
  order_context: { id: `o-${id}`, status: "in_Delivered", updated_at: `orden-${id}`, client_name: "Colegio San Andrés" },
  ...extra,
});

export const makeReminder = (extra = {}) => ({
  id: "m1",
  client_id: "c1",
  created_by: "julia",
  remind_at: "2026-12-23T13:00:00.000Z",
  note: "Llamar a contabilidad",
  status: "scheduled",
  visibility_scope: "cashier_shared",
  updated_at: "m-v1",
  ...extra,
});
