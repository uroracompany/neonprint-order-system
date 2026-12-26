// What Administración changed in an order, as OrderReviewCard tells it.
import { getWrittenReason } from "./adminOrderActions";
import { getOrderDelivery } from "./orderStage";

const describe = (field, value) => (field === "delivery_date" && value ? getOrderDelivery({ delivery_date: value }).longLabel : String(value ?? "").trim());

/**
 * One line for each thing that changed: [{ key, label, before, after }]. Something changed twice is told once, how it was at
 * first and how it is now; each file that came or went has its own line.
 */
export function joinChanges(reviews) {
  const lines = new Map();
  reviews.flatMap((review) => review.changed_fields || []).forEach(({ field, label, old_value: before, new_value: after }, index) => {
    const key = field === "order_file_url" ? `${field}-${index}` : field || label;
    lines.set(key, { key, field, label, before: lines.has(key) ? lines.get(key).before : before, after });
  });
  return [...lines.values()]
    .map((line) => ({ key: line.key, label: line.label, before: describe(line.field, line.before), after: describe(line.field, line.after) || (line.field === "order_file_url" ? "Se quitó" : "Sin definir") }))
    .filter((line) => line.before !== line.after);
}

/** Why it was done, when somebody wrote it. */
export const listReasons = (reviews) => [...new Set(reviews.map((review) => getWrittenReason(review.metadata?.reason_detail)).filter(Boolean))];
