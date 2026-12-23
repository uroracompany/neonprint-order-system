import { Icons } from "./icons";

const PRESENTATION = {
  route_quote: ["Enviar a Caja", "Mover la orden al flujo de Caja", Icons.Money],
  set_quote_assignee: ["Gestionar responsable de Caja", "Asignar, cambiar o quitar responsable", Icons.Users],
  route_sales: ["Regresar a Ventas", "Elegir el vendedor que retomará la orden", Icons.ArrowLeft],
  register_payment: ["Registrar pago", "Pago completo o parcial; el crédito se salda en Caja", Icons.Receipt],
  route_production: ["Enviar a Producción", "Asignar responsables por área", Icons.Package],
  set_delivery_assignee: ["Cambiar responsable de Entrega", "Elegir quién entregará la orden", Icons.Truck],
  return_to_production: ["Regresar a Producción", "Volver a trabajar los archivos en Producción", Icons.ArrowLeft],
  return_to_termination: ["Regresar a Terminación", "Volver a trabajar los archivos en Terminación", Icons.ArrowLeft],
  authorize_production: ["Autorizar Producción", "El responsable operativo podrá enviarla", Icons.Check],
  edit_order: ["Editar orden", "Cambiar los datos de la orden", Icons.Edit],
  archive_order: ["Archivar orden", "Quitarla de la lista activa", Icons.Archive],
  return_to_quote: ["Regresar a Caja", "Vuelve a Caja con sus archivos", Icons.ArrowLeft],
  reassign_production: ["Reasignar Producción", "Cambiar responsables de áreas de Producción", Icons.Users],
  manage_files: ["Gestionar archivos", "Administrar únicamente los archivos permitidos en esta etapa", Icons.File],
  mark_delivered: ["Marcar como entregado", "Pasar la orden a estado Entregado", Icons.CheckCircle],
  return_to_completed: ["Volver a Completado", "Regresar la orden de Entregado a Completado", Icons.ArrowLeft],
  route_design: ["Enviar a Diseño", "Mover la orden al flujo de Diseño", Icons.Brush],
  set_designer_assignee: ["Gestionar diseñador", "Asignar, cambiar o quitar responsable", Icons.Users],
  return_to_design: ["Regresar a Diseño", "Vuelve al diseñador con sus archivos", Icons.ArrowLeft],
  assign_seller: ["Asignar vendedor", "Asignar o cambiar el vendedor responsable", Icons.Users],
  block_order: ["Bloquear temporalmente", "Detener avances mientras se resuelve una incidencia", Icons.AlertCircle],
  update_block: ["Actualizar bloqueo", "Cambiar responsable o fecha estimada", Icons.Clock],
  resume_order: ["Reanudar orden", "Retirar el bloqueo operativo", Icons.CheckCircle],
  set_priority: ["Cambiar prioridad", "Alternar entre orden Normal y 911", Icons.AlertCircle],
  cancel_order: ["Cancelar orden", "Cancelar con motivo y conservar la etapa de origen", Icons.Trash],
  reopen_cancelled: ["Reabrir orden", "Restaurar la última etapa segura", Icons.ArrowLeft],
  approve_commercial_review: ["Aprobar revisión comercial", "Confirmar la revisión de Caja", Icons.CheckCircle],
};

// These labels are part of the Spanish UI vocabulary.  A legacy or cached
// catalogue can omit accents, but it must not downgrade the visible copy.
const CANONICAL_TITLE_KEYS = new Set(["reassign_production"]);

const ROLE_SELECTOR = {
  quote: { label: "Responsable de Caja", users: "quote", optional: true, hint: "Sin asignar, la orden queda bajo control de Administración." },
  seller: { label: "Vendedor responsable", users: "seller", optional: true, hint: "Sin asignar, la orden queda bajo control de Administración." },
  designer: { label: "Diseñador responsable", users: "designer", optional: false },
  delivery: { label: "Responsable de Entrega", users: "delivery", optional: false },
};

const DEFAULT_REASONS = [
  ["client_request", "Solicitud del cliente"],
  ["assignment_correction", "Corrección de responsable"],
  ["workflow_correction", "Corrección de flujo"],
  ["quality_rework", "Retrabajo o calidad"],
  ["operational_priority", "Prioridad operativa"],
  ["other", "Otro"],
];

export function getAdminActionPresentation(action = {}) {
  const [fallbackTitle, fallbackDescription, Icon] = PRESENTATION[action.key] || [action.key || "Acción administrativa", "", Icons.Settings];
  return {
    title: CANONICAL_TITLE_KEYS.has(action.key) ? fallbackTitle : action.label || fallbackTitle,
    description: action.description || fallbackDescription,
    Icon,
  };
}

export function getAdminTargetSelector(action = {}) {
  const requirements = action.requirements || {};
  const selector = ROLE_SELECTOR[requirements.target_role];
  if (!selector) return null;
  return {
    ...selector,
    optional: requirements.target_required === false || selector.optional,
    label: requirements.target_label || selector.label,
    hint: requirements.target_hint || selector.hint,
  };
}

export function getAdminReasonOptions(action = {}) {
  const allowed = action.requirements?.reason_categories;
  if (!Array.isArray(allowed) || allowed.length === 0) return DEFAULT_REASONS;
  return DEFAULT_REASONS.filter(([key]) => allowed.includes(key));
}

// Start of the confirmation shown after each command ("… correctamente").
export const ORDER_COMMAND_RESULT = {
  route_quote: "Orden enviada a Caja",
  route_design: "Orden enviada a Diseño",
  route_sales: "Orden regresada a Ventas",
  return_to_quote: "Orden regresada a Caja",
  return_to_design: "Orden regresada a Diseño",
  return_to_production: "Orden regresada a Producción",
  return_to_termination: "Orden regresada a Terminación",
  return_to_completed: "Orden regresada a Completada",
  mark_delivered: "Orden marcada como Entregada",
  assign_seller: "Vendedor actualizado",
  set_designer_assignee: "Diseñador actualizado",
  set_quote_assignee: "Responsable de Caja actualizado",
  set_delivery_assignee: "Responsable de Entrega actualizado",
  register_payment: "Pago registrado",
  approve_commercial_review: "Revisión comercial aprobada",
  set_priority: "Prioridad actualizada",
  block_order: "Orden bloqueada",
  update_block: "Bloqueo actualizado",
  resume_order: "Orden reanudada",
  cancel_order: "Orden cancelada",
  reopen_cancelled: "Orden reabierta",
};
