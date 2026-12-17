// Plan 20261216-ventas-crea-diseno-completa: Sales creates an order with the client, the order type and an optional
// delivery date; the designer assigned to it completes the work description and the Voucher before Caja.
// These helpers keep that rule in one place for every screen.

const hasText = (value) => typeof value === "string" && value.trim().length > 0;

// Shown wherever an order has no description yet (the designer writes it).
export const MISSING_DESCRIPTION_LABEL = "Sin descripción (la agrega Diseño)";
// Shorter form for the description row of an order detail.
export const MISSING_DESCRIPTION_SHORT_LABEL = "La agrega Diseño";

export const getOrderDescriptionText = (order, fallback = MISSING_DESCRIPTION_LABEL) => (
  hasText(order?.description) ? order.description.trim() : fallback
);

// What the designer still has to complete. Description and Voucher block "Enviar a Caja";
// a "Por definir" delivery date is only a reminder (owner decision D4).
export const getOrderCompletionGaps = (order) => {
  const missingDescription = !hasText(order?.description);
  const missingVoucher = !hasText(order?.preview_image);
  const deliveryDatePending = !hasText(order?.delivery_date ? String(order.delivery_date) : "");
  const blocking = [];
  if (missingDescription) blocking.push("descripción");
  if (missingVoucher) blocking.push("voucher");
  return {
    missingDescription,
    missingVoucher,
    deliveryDatePending,
    blocking,
    needsCompletion: blocking.length > 0,
  };
};

// "agrega la descripción y el voucher" / "agrega la descripción" / "agrega el voucher".
export const describeCompletionGaps = (gaps) => {
  const parts = [];
  if (gaps?.missingDescription) parts.push("la descripción");
  if (gaps?.missingVoucher) parts.push("el voucher");
  if (parts.length === 0) return "";
  return `agrega ${parts.join(" y ")}`;
};
