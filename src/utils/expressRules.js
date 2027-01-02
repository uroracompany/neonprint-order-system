// The express invoice (ADR 0013): one or two simple products, each one of its own department, that Diseño charges at once. The
// order goes to Control de caja with its files and, when its payment is confirmed, to Producción by itself.
import { ORDER_STATUS, getPrintTypes, isOrderStatusIn } from "./constants";
import { getAreaProducers } from "./designerFileSettings";
import { checkInvoiceDraft, isPaidRemotely, newInvoiceLine } from "./invoiceRules";
import { parseMoney } from "./money";
import { describeWorkPlace } from "./productionWork";

export const MAX_EXPRESS_PRODUCTS = 2;
// How the files of an order go after their window closes. SAVED: they are in, but the list could not be read again yet.
export const FILE_UPLOAD = { UPLOADING: "uploading", SAVED: "saved", FAILED: "failed" };
const listFormat = new Intl.ListFormat("es", { type: "conjunction" });

/** A line of the invoice that also says who makes it and with what file. */
export const newExpressProduct = () => newInvoiceLine({ area: "", type: "", personId: "", file: null });
export const newExpressDraft = (client = null) => ({ client, location: "shop", receipt: null, products: [newExpressProduct()] });

// The product before this one that is of the same area: an area has one person in the whole order.
const getTwin = (product, products) => products.slice(0, products.indexOf(product)).find((other) => other.area && other.area === product.area);

/** Among whom the person of a product is chosen; none when there is nothing to choose. `team`: the one of useProductionTeam. */
export function getExpressPeople(product, products, team) {
  const area = team.areas.find((item) => item.code === product.area);
  if (!area || area.leaderId || getTwin(product, products)) return [];
  const people = getAreaProducers(area.code, team);
  return people.length > 1 ? people : [];
}

/** What one product still needs, or empty. */
export function getProductProblem(product, products, team) {
  if (!product.description.trim()) return "Escribe qué se va a hacer";
  if (!product.area) return "Elige el departamento";
  if (getPrintTypes(product.area).length && !product.type) return "Elige el tipo";
  if (getExpressPeople(product, products, team).length && !product.personId) return "Elige quién lo hace";
  return checkInvoiceDraft({ lines: [product], discount: "", plan: "full", amount: "", location: "shop" }, { hasClient: true }).problem;
}

/** { total, problem } of what is written. */
export function checkExpressDraft(draft, team) {
  const { products } = draft;
  const { total } = checkInvoiceDraft({ lines: products, discount: "", plan: "full", amount: "", location: "shop" }, { hasClient: true });
  const problems = products.map((product) => getProductProblem(product, products, team));
  const index = problems.findIndex(Boolean);
  if (index >= 0) return { total, problem: products.length > 1 ? `Producto ${index + 1}: ${problems[index].toLowerCase()}` : problems[index] };
  const withoutFile = products.findIndex((product) => !product.file);
  if (withoutFile >= 0) return { total, problem: products.length > 1 ? `Falta el archivo del producto ${withoutFile + 1}` : "Falta el archivo para imprimir" };
  return { total, problem: isPaidRemotely(draft.location) && !draft.receipt ? "Falta la foto del comprobante de pago" : "" };
}

/** What the database receives of each product. */
export const toExpressProducts = ({ products }) => products.map((product) => ({
  description: product.description.trim(),
  quantity: parseMoney(product.quantity),
  unit_price: parseMoney(product.price),
  area: product.area,
  type: product.type || null,
  person: product.personId || null,
}));

// "50 volantes" already says how many: with the quantity before it would read "50 x 50 volantes".
const withQuantity = (description, quantity) => (quantity && quantity !== "1" && !description.startsWith(`${quantity} `) ? `${quantity} x ${description}` : description);

/** What was written, as the work of a normal order. */
export const describeExpressWork = ({ products }) => products
  .filter((product) => product.description.trim())
  .map(({ description, quantity }) => withQuantity(description.trim(), quantity.trim()))
  .join("\n");

const getPlace = ({ area, type }) => describeWorkPlace({ production_area_code: area, print_type: type });
/** "DTF UV y Ploteo Roland". `express`: orders.express. */
export const describeExpress = (express) => listFormat.format([...new Set(express.map(getPlace))]);

/**
 * The products of an express order that still have no file, before Producción: [{ position, name, place }]. None once there are as many
 * files as products, even if they were added in the page of the order.
 */
export function getMissingExpressFiles(order) {
  if (!order.express || !isOrderStatusIn(order.status, [ORDER_STATUS.IN_DESIGN, ORDER_STATUS.IN_QUOTE])) return [];
  const files = order.order_production_files || [];
  if (files.length >= order.express.length) return [];
  return order.express
    .map((product, position) => ({ position, name: product.name, place: getPlace(product), file: product.file }))
    .filter(({ file }) => !files.some((row) => row.id === file));
}
