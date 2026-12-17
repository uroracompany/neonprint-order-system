// Resolves the single "next action" banner shown at the top of the Designer order detail modal.
// Pure on purpose: the modal computes its existing predicates (can send to Caja, can route to
// Production, files configured, ...) and passes them in, so the banner can never disagree with the
// footer buttons. Priority is top-to-bottom in the returned order below.

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const overdueLabel = (days) => `Atrasada ${plural(days, "día", "días")}`;

/**
 * @param {object} input
 * @param {boolean} input.canAct            current user is the assigned designer, order not archived/blocked
 * @param {boolean} input.isBlocked         assigned designer looking at a blocked order
 * @param {"design"|"quote"|"other"} input.stage
 * @param {number} input.overdueDays        0 when not overdue / terminal
 * @param {boolean} input.hasVoucher
 * @param {{ total: number, unconfigured: number }} input.files
 * @param {boolean} input.filesBusy
 * @param {boolean} input.hasPendingReview  Caja/Admin changed something the designer must acknowledge
 * @param {boolean} input.isReturned        Caja returned the order to Design
 * @param {string}  input.returnReason
 * @param {boolean} input.canSendToCashier
 * @param {boolean} input.canRouteToProduction
 * @param {null|"payment"|"authorization"|"files"} input.quoteWait  why Production cannot be started yet
 * @param {null|{ missingDescription: boolean, missingVoucher: boolean }} input.salesCompletion
 *   a Sales order the designer still has to complete (plan 20261216-ventas-crea-diseno-completa)
 * @returns {null | { id: string, tone: "danger"|"warning"|"info"|"success", title: string, detail: string,
 *   cta?: { target: "files"|"voucher"|"complete-order"|"send-cashier"|"send-production"|"acknowledge-review", label: string } }}
 */
export function getDesignerNextAction({
  canAct = false,
  isBlocked = false,
  stage = "other",
  overdueDays = 0,
  hasVoucher = false,
  files = { total: 0, unconfigured: 0 },
  filesBusy = false,
  hasPendingReview = false,
  isReturned = false,
  returnReason = "",
  canSendToCashier = false,
  canRouteToProduction = false,
  quoteWait = null,
  salesCompletion = null,
} = {}) {
  if (isBlocked) {
    return {
      id: "blocked",
      tone: "danger",
      title: "Orden bloqueada",
      detail: "No puedes avanzarla hasta que se desbloquee.",
    };
  }
  if (!canAct) return null;

  const isOverdue = overdueDays > 0;
  const total = Math.max(0, Number(files?.total) || 0);
  const unconfigured = Math.max(0, Number(files?.unconfigured) || 0);

  if (hasPendingReview) {
    return {
      id: "pending-review",
      tone: "warning",
      title: "Revisa los cambios hechos en esta orden",
      detail: "Caja o Administración modificó la orden. Confirma que lo viste para continuar.",
      cta: { target: "acknowledge-review", label: "Marcar como revisado" },
    };
  }

  if (stage === "design") {
    // A Sales order arrives with only client, type and date: first the designer completes description and Voucher.
    if (salesCompletion?.missingDescription || salesCompletion?.missingVoucher) {
      const parts = [];
      if (salesCompletion.missingDescription) parts.push("la descripción del trabajo");
      if (salesCompletion.missingVoucher) parts.push("el voucher");
      return {
        id: "complete-sales-order",
        tone: isOverdue ? "danger" : "warning",
        title: isOverdue ? `${overdueLabel(overdueDays)} · completa la orden de Ventas` : "Completa la orden de Ventas",
        detail: `Agrega ${parts.join(" y ")} para poder enviarla a Caja.`,
        cta: { target: "complete-order", label: "Completar orden" },
      };
    }

    if (isReturned) {
      const reason = String(returnReason || "").trim();
      return {
        id: "returned",
        tone: "warning",
        title: "Caja devolvió la orden",
        detail: reason ? `Motivo: ${reason}` : "Corrige lo indicado y vuelve a enviarla a Caja.",
        cta: canSendToCashier
          ? { target: "send-cashier", label: "Enviar a caja" }
          : { target: "files", label: "Ir a Archivos" },
      };
    }

    if (filesBusy) {
      return {
        id: "saving-files",
        tone: "info",
        title: "Guardando archivos...",
        detail: "Espera a que termine el guardado para continuar.",
      };
    }

    if (canSendToCashier) {
      return {
        id: "ready-cashier",
        tone: "success",
        title: isOverdue ? `${overdueLabel(overdueDays)} · lista para enviar a Caja` : "Todo listo para enviar a Caja",
        detail: isOverdue
          ? "Tiene el Voucher y los archivos configurados: envíala ahora."
          : "Tiene el Voucher y todos los archivos configurados.",
        cta: { target: "send-cashier", label: "Enviar a caja" },
      };
    }

    const missing = [];
    if (!hasVoucher) missing.push({ key: "voucher", label: "el Voucher", cta: { target: "voucher", label: "Agregar voucher" } });
    if (total === 0) missing.push({ key: "files", label: "los archivos de producción", cta: { target: "files", label: "Subir archivos" } });
    else if (unconfigured > 0) {
      missing.push({
        key: "config",
        label: `configurar ${plural(unconfigured, "archivo", "archivos")} (nombre, área y responsable)`,
        cta: { target: "files", label: "Configurar archivos" },
      });
    }
    if (!missing.length) return null;

    const nothingLoaded = !hasVoucher && total === 0;
    if (isOverdue) {
      return {
        id: nothingLoaded ? "overdue-empty" : "overdue-partial",
        tone: "danger",
        title: nothingLoaded
          ? `${overdueLabel(overdueDays)} y sin trabajo cargado`
          : overdueLabel(overdueDays),
        detail: nothingLoaded
          ? "Sube el Voucher y los archivos de producción para poder enviarla a Caja."
          : `Falta ${missing.map((item) => item.label).join(" y ")} para enviarla a Caja.`,
        cta: missing.find((item) => item.key !== "voucher")?.cta || missing[0].cta,
      };
    }

    const first = missing[0];
    const ids = { voucher: "missing-voucher", files: "missing-files", config: "unconfigured-files" };
    const titles = {
      voucher: "Falta el Voucher",
      files: "Falta subir los archivos de producción",
      config: `${plural(unconfigured, "archivo sin configurar", "archivos sin configurar")}`,
    };
    return {
      id: ids[first.key],
      tone: "warning",
      title: titles[first.key],
      detail: missing.length > 1
        ? `Falta ${missing.map((item) => item.label).join(" y ")} para poder enviar a Caja.`
        : first.key === "config"
          ? "Asigna nombre, área de producción y responsable a cada archivo para poder enviar a Caja."
          : `Falta ${first.label} para poder enviar a Caja.`,
      cta: first.cta,
    };
  }

  if (stage === "quote") {
    if (canRouteToProduction) {
      return {
        id: "ready-production",
        tone: "success",
        title: isOverdue ? `${overdueLabel(overdueDays)} · lista para enviar a Producción` : "Lista para enviar a Producción",
        detail: "Caja ya autorizó la orden y los archivos tienen su área asignada.",
        cta: { target: "send-production", label: "Enviar a Producción" },
      };
    }
    if (quoteWait === "payment") {
      return {
        id: "waiting-payment",
        tone: "info",
        title: "En Caja: esperando el pago",
        detail: "Caja debe registrar el pago antes de que puedas enviarla a Producción.",
      };
    }
    if (quoteWait === "authorization") {
      return {
        id: "waiting-authorization",
        tone: "info",
        title: "En Caja: esperando la autorización",
        detail: "Caja debe autorizar el envío a Producción.",
      };
    }
    if (quoteWait === "files") {
      return {
        id: "assign-areas",
        tone: isOverdue ? "danger" : "warning",
        title: isOverdue ? `${overdueLabel(overdueDays)} · asigna el área de producción` : "Asigna el área de producción",
        detail: "Todos los archivos necesitan un área de producción para habilitar el envío a Producción.",
        cta: { target: "files", label: "Ir a Archivos" },
      };
    }
  }

  return null;
}
