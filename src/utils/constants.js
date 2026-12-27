import { fixSpanishAccents } from "./spanishText.js";
// LISTADO DE CONSTANTES Y CONFIGURACIONES PARA LA APLICACIÓN DE GESTIÓN DE ÓRDENES DE NEONPRINT

/* Valores de estado de orden estandarizados para toda la aplicación
estos valores son usados en la base de datos, lógica de negocio y para normalizar entradas de usuario (alias) */
export const ORDER_STATUS = {
  PENDING: "Pending",
  IN_DESIGN: "in_Design",
  IN_QUOTE: "in_Quote",
  IN_PRODUCTION: "in_Production",
  IN_TERMINATION: "in_Termination",
  IN_COMPLETED: "in_Completed",
  IN_DELIVERED: "in_Delivered",
  CANCELLED: "cancelled",
};

export const PAYMENT_STATUS = {
  PENDING: "Pending_Payment",
  PARTIAL: "parcial",
  PAID: "pagado",
  CREDIT: "credito",
};

export const PRODUCTION_AREAS = [
  { code: "digital", label: "Digital", role: "digital_producer" },
  { code: "dtf", label: "DTF", role: "dtf_producer" },
  { code: "ploteo", label: "Ploteo", role: "ploteo_producer" },
];

export const PRODUCTION_AREA_ROLES = PRODUCTION_AREAS.reduce((acc, area) => {
  acc[area.role] = area.code;
  return acc;
}, {});

export const PRODUCTION_AREA_LABELS = PRODUCTION_AREAS.reduce((acc, area) => {
  acc[area.code] = area.label;
  return acc;
}, {});

// What each file is, in the areas that make more than one thing. The database keeps the code (order_production_files.print_type).
export const PRINT_TYPES = [
  { code: "textil", area: "dtf", label: "DTF Textil", shortLabel: "Textil" },
  { code: "uv", area: "dtf", label: "DTF UV", shortLabel: "UV" },
  { code: "sticker", area: "dtf", label: "DTF Stickers", shortLabel: "Stickers" },
  { code: "estandar", area: "ploteo", label: "Estándar", shortLabel: "Estándar" },
  { code: "roland", area: "ploteo", label: "Roland", shortLabel: "Roland" },
];
export const getPrintTypes = (areaCode) => PRINT_TYPES.filter((type) => type.area === areaCode);
export const getPrintType = (code) => PRINT_TYPES.find((type) => type.code === code) || null;

export const PRODUCTION_FILE_STATUS = {
  PENDING: "pending",
  IN_PRODUCTION: "in_production",
  IN_TERMINATION: "in_termination",
  COMPLETED: "completed",
};

export const PRODUCTION_FILE_STATUS_LABELS = {
  [PRODUCTION_FILE_STATUS.PENDING]: "Pendiente",
  [PRODUCTION_FILE_STATUS.IN_PRODUCTION]: "En producción",
  [PRODUCTION_FILE_STATUS.IN_TERMINATION]: "En terminación",
  [PRODUCTION_FILE_STATUS.COMPLETED]: "Completado",
};

export const getProductionAreaForRole = (role) => PRODUCTION_AREA_ROLES[String(role || "").trim()] || null;
export const getProductionAreaLabel = (code) => PRODUCTION_AREA_LABELS[code] || "Sin clasificar";


/* Mapeo de alias para estados de orden, 
permite normalizar entradas de usuario en diferentes idiomas o formatos a los valores estandarizados definidos en ORDER_STATUS.
y permite manejrar estados unicos y especificos en la base de dtos, mientras se acepta una variedad de términos comunes para cada estado en la interfaz de usuario.*/
export const ORDER_STATUS_ALIASES = {
  pending: ORDER_STATUS.PENDING,
  pendiente: ORDER_STATUS.PENDING,
  in_design: ORDER_STATUS.IN_DESIGN,
  "in design": ORDER_STATUS.IN_DESIGN,
  diseño: ORDER_STATUS.IN_DESIGN,
  diseno: ORDER_STATUS.IN_DESIGN,
  in_quote: ORDER_STATUS.IN_QUOTE,
  in_quotation: ORDER_STATUS.IN_QUOTE,
  cotizacion: ORDER_STATUS.IN_QUOTE,
  cotización: ORDER_STATUS.IN_QUOTE,
  quote: ORDER_STATUS.IN_QUOTE,
  "en produccion": ORDER_STATUS.IN_PRODUCTION,
  "en producción": ORDER_STATUS.IN_PRODUCTION,
  produccion: ORDER_STATUS.IN_PRODUCTION,
  producción: ORDER_STATUS.IN_PRODUCTION,
  in_production: ORDER_STATUS.IN_PRODUCTION,
  terminacion: ORDER_STATUS.IN_TERMINATION,
  terminación: ORDER_STATUS.IN_TERMINATION,
  in_termination: ORDER_STATUS.IN_TERMINATION,
  "en entrega": ORDER_STATUS.IN_DELIVERED,
  entregado: ORDER_STATUS.IN_DELIVERED,
  entregada: ORDER_STATUS.IN_DELIVERED,
  in_delivered: ORDER_STATUS.IN_DELIVERED,
  completada: ORDER_STATUS.IN_COMPLETED,
  completado: ORDER_STATUS.IN_COMPLETED,
  completed: ORDER_STATUS.IN_COMPLETED,
  in_completed: ORDER_STATUS.IN_COMPLETED,
  cancelada: ORDER_STATUS.CANCELLED,
  cancelado: ORDER_STATUS.CANCELLED,
  cancelled: ORDER_STATUS.CANCELLED,
};

// Función para normalizar el estado de orden, convierte cualquier alias o formato a los valores estandarizados definidos en ORDER_STATUS
export const normalizeOrderStatus = (value) => {
  const rawValue = String(value || "").trim();
  if (!rawValue) return "";
  return ORDER_STATUS_ALIASES[rawValue.toLowerCase()] || rawValue;
};

// Funciones de utilidad para validar estados de orden, usadas en validaciones de formularios, lógica de negocio y componentes de UI
export const isOrderStatus = (value, expectedStatus) => normalizeOrderStatus(value) === expectedStatus;
export const isOrderStatusIn = (value, expectedStatuses) => expectedStatuses.includes(normalizeOrderStatus(value));

// Lista completa de estados de orden para uso en filtros, validaciones y lógica de negocio
export const STATUS_OPTIONS = [
  ORDER_STATUS.PENDING,
  ORDER_STATUS.IN_DESIGN,
  ORDER_STATUS.IN_QUOTE,
  ORDER_STATUS.IN_PRODUCTION,
  ORDER_STATUS.IN_TERMINATION,
  ORDER_STATUS.IN_DELIVERED,
  ORDER_STATUS.IN_COMPLETED,
  ORDER_STATUS.CANCELLED,
];

// Estados que representan la fase de producción, usados para filtrar órdenes en la vista de producción y para validar transiciones de estado
export const PRODUCTION_TRACKING_STATUS_OPTIONS = [
  ORDER_STATUS.IN_PRODUCTION,
  ORDER_STATUS.IN_TERMINATION,
  ORDER_STATUS.IN_DELIVERED,
  ORDER_STATUS.IN_COMPLETED,
];

export const PAYMENT_STATUS_ALIASES = {
  pending_payment: PAYMENT_STATUS.PENDING,
  "pending payment": PAYMENT_STATUS.PENDING,
  pendiente: PAYMENT_STATUS.PENDING,
  parcial: PAYMENT_STATUS.PARTIAL,
  partial: PAYMENT_STATUS.PARTIAL,
  pagado: PAYMENT_STATUS.PAID,
  paid: PAYMENT_STATUS.PAID,
  credito: PAYMENT_STATUS.CREDIT,
  crédito: PAYMENT_STATUS.CREDIT,
  credit: PAYMENT_STATUS.CREDIT,
};

export const normalizePaymentStatus = (value) => {
  const rawValue = String(value || "").trim();
  if (!rawValue) return "";
  return PAYMENT_STATUS_ALIASES[rawValue.toLowerCase()] || rawValue;
};

export const isPaymentStatus = (value, expectedStatus) => normalizePaymentStatus(value) === expectedStatus;
export const isPaymentPaid = (value) => isPaymentStatus(value, PAYMENT_STATUS.PAID);
export const isPaymentPartial = (value) => isPaymentStatus(value, PAYMENT_STATUS.PARTIAL);
export const isPaymentCredit = (value) => isPaymentStatus(value, PAYMENT_STATUS.CREDIT);
export const isPaymentProductionEligible = (value) => (
  isPaymentPaid(value) || isPaymentPartial(value) || isPaymentCredit(value)
);
export const isPaymentDeliveryEligible = (value) => (
  isPaymentPaid(value) || isPaymentCredit(value)
);
export const PAYMENT_OPTIONS = [PAYMENT_STATUS.PENDING, PAYMENT_STATUS.PARTIAL, PAYMENT_STATUS.CREDIT, PAYMENT_STATUS.PAID];

export const UI_TERMS = {
  cotizacion: "Caja",
  delivery: "Entrega",
};

const UI_TERM_REPLACEMENTS = [
  // Caja registers payments; it does not quote. The server still writes "para cotizar" in the assignment notice.
  [/\bNueva orden para cotizar\b/g, "Nueva orden en Caja"],
  [/\buna nueva orden para cotizar\b/g, "una nueva orden en Caja"],
  [/\bCotización\b/g, UI_TERMS.cotizacion],
  [/\bCotizacion\b/g, UI_TERMS.cotizacion],
  [/\bcotización\b/g, UI_TERMS.cotizacion],
  [/\bcotizacion\b/g, UI_TERMS.cotizacion],
  [/\bCotizador(?:a|es|as)?\b/g, "Responsable de caja"],
  [/\bcotizador(?:a|es|as)?\b/g, "responsable de caja"],
  [/\bQuote\b/g, UI_TERMS.cotizacion],
  [/\bquote\b/g, UI_TERMS.cotizacion],
  [/\bDelivery\b/g, UI_TERMS.delivery],
  [/\bdelivery\b/g, UI_TERMS.delivery],
  [/\bEntregador(?:a|es|as)?\b/g, UI_TERMS.delivery],
  [/\bentregador(?:a|es|as)?\b/g, UI_TERMS.delivery.toLowerCase()],
  [/\bRepartidor(?:a|es|as)?\b/g, UI_TERMS.delivery],
  [/\brepartidor(?:a|es|as)?\b/g, UI_TERMS.delivery.toLowerCase()],
  [/\bDiseno\b/g, "Diseño"],
  [/\bdiseno\b/g, "diseño"],
];

export const formatUiTerms = (value) => {
  if (typeof value !== "string") return value;
  return fixSpanishAccents(UI_TERM_REPLACEMENTS.reduce(
    (text, [pattern, replacement]) => text.replace(pattern, replacement),
    value
  ));
};

// Etiquetas legibles para estados de pago, mapeados a los valores de PAYMENT_OPTIONS
export const PAYMENT_LABELS = {
  [PAYMENT_STATUS.PENDING]: "Pendiente",
  [PAYMENT_STATUS.PARTIAL]: "Pago parcial",
  [PAYMENT_STATUS.CREDIT]: "Pago a crédito",
  [PAYMENT_STATUS.PAID]: "Pagado",
};

// Flujo simplificado para vistas Internas (sin diseño, solo etapas clave)
export const FLOW_STEPS = [
  { key: ORDER_STATUS.PENDING, label: "Pendiente" },
  { key: ORDER_STATUS.IN_DESIGN, label: "Diseño" },
  { key: ORDER_STATUS.IN_QUOTE, label: UI_TERMS.cotizacion },
  { key: ORDER_STATUS.IN_PRODUCTION, label: "Producción" },
  { key: ORDER_STATUS.IN_TERMINATION, label: "Terminación" },
  { key: ORDER_STATUS.IN_COMPLETED, label: "Completada" },
  { key: ORDER_STATUS.IN_DELIVERED, label: "Entregado" },
];

// Flujo simplificado para vistas externas (sin diseño, solo etapas clave)
export const FLOW_STEPS_EXTERNAL = [
  { key: ORDER_STATUS.PENDING, label: "Pendiente" },
  { key: ORDER_STATUS.IN_QUOTE, label: UI_TERMS.cotizacion },
  { key: ORDER_STATUS.IN_PRODUCTION, label: "Producción" },
  { key: ORDER_STATUS.IN_TERMINATION, label: "Terminación" },
  { key: ORDER_STATUS.IN_COMPLETED, label: "Completada" },
  { key: ORDER_STATUS.IN_DELIVERED, label: "Entregado" },
];

// FUNCIONES UTILIDAD PARA FORMATEO
export const normalizeText = (value) => String(value || "").trim().toLowerCase();
const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

// Una fecha sin hora ("2026-12-20", p. ej. delivery_date) es una fecha de calendario, no un instante.
// new Date("2026-12-20") la interpreta como medianoche UTC y en zonas con offset negativo se muestra un dia antes.
// Se construye como hora local (mediodia) para que el dia mostrado sea siempre el guardado.
export const toDisplayDate = (value) => {
  if (typeof value === "string") {
    const match = DATE_ONLY_PATTERN.exec(value.trim());
    if (match) {
      const [, year, month, day] = match;
      const local = new Date(Number(year), Number(month) - 1, Number(day), 12);
      const isRealDay = local.getMonth() === Number(month) - 1 && local.getDate() === Number(day);
      return isRealDay ? local : new Date(Number.NaN);
    }
  }
  return new Date(value);
};

// Parsea URLs de archivos (puede ser JSON array o string)
export const parseFileUrls = (value) => {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return String(value).split(/\r?\n|,/).map(item => item.trim()).filter(Boolean);
  }
};
// Extrae el nombre de archivo de una URL (sin parámetros de query)
export const isUrgentOrder = (order) => String(order?.order_type || "").toLowerCase().includes("911");

export const getFileNameFromUrl = (value) => {
  if (!value) return "Archivo";
  try {
    return decodeURIComponent(String(value).split("/").pop().split("?")[0]);
  } catch {
    return String(value).split("/").pop() || "Archivo";
  }
};
export const ARCHIVE_MODULES = {
  PRODUCTION: "production",
  ADMIN: "admin",
  DESIGNER: "designer",
  SELLER: "seller",
  QUOTE: "quote",
  DELIVERY: "delivery",
};

export const ARCHIVE_MODULE_CONFIG = {
  [ARCHIVE_MODULES.PRODUCTION]: {
    archivableStatuses: [ORDER_STATUS.IN_COMPLETED, ORDER_STATUS.IN_DELIVERED],
    dbField: null,
    usesRpc: true,
    rpcName: "set_production_order_archive",
    isPerUser: true,
  },
  [ARCHIVE_MODULES.ADMIN]: {
    archivableStatuses: [ORDER_STATUS.CANCELLED, ORDER_STATUS.IN_COMPLETED, ORDER_STATUS.IN_DELIVERED],
    dbField: "is_archived_admin",
    usesRpc: false,
    isPerUser: false,
  },
  [ARCHIVE_MODULES.DESIGNER]: {
    archivableStatuses: [ORDER_STATUS.CANCELLED, ORDER_STATUS.IN_COMPLETED, ORDER_STATUS.IN_DELIVERED],
    dbField: "is_archived_designer",
    usesRpc: false,
    isPerUser: false,
  },
  [ARCHIVE_MODULES.SELLER]: {
    archivableStatuses: [ORDER_STATUS.CANCELLED, ORDER_STATUS.IN_DELIVERED, ORDER_STATUS.IN_COMPLETED],
    dbField: "is_archived",
    usesRpc: false,
    isPerUser: false,
  },
  [ARCHIVE_MODULES.QUOTE]: {
    archivableStatuses: null,
    requiresPaymentPaid: true,
    dbField: "is_archived_quote",
    usesRpc: false,
    isPerUser: false,
  },
  [ARCHIVE_MODULES.DELIVERY]: {
    archivableStatuses: [ORDER_STATUS.IN_DELIVERED],
    dbField: "is_archived_delivery",
    usesRpc: false,
    isPerUser: false,
  },
};
