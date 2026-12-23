import { useState } from "react";
import { Icons } from "../../utils/icons";
import { PRODUCTION_FILE_STATUS } from "../../utils/constants";
import { openOrderAssetUrl, requiresOrderAssetGateway } from "../../utils/fileAccess";
import { formatFileSize } from "../../utils/uploadOrderAsset";
import { OrderFileThumbnail } from "../designer/DesignerOrderFiles";
import "./ProductionFileRow.css";

const STATUS_STEPS = [
  { status: PRODUCTION_FILE_STATUS.IN_PRODUCTION, label: "En producción", actionTitle: "Volver a producción" },
  { status: PRODUCTION_FILE_STATUS.IN_TERMINATION, label: "En terminación", actionTitle: "Marcar en terminación" },
  { status: PRODUCTION_FILE_STATUS.COMPLETED, label: "Completado", actionTitle: "Marcar completado" },
];

// Same transitions the production flow already allowed with the old action buttons.
const ALLOWED_TARGETS = {
  [PRODUCTION_FILE_STATUS.PENDING]: [PRODUCTION_FILE_STATUS.IN_TERMINATION],
  [PRODUCTION_FILE_STATUS.IN_PRODUCTION]: [PRODUCTION_FILE_STATUS.IN_TERMINATION],
  [PRODUCTION_FILE_STATUS.IN_TERMINATION]: [PRODUCTION_FILE_STATUS.IN_PRODUCTION, PRODUCTION_FILE_STATUS.COMPLETED],
  // A completed file can go back one step, unless the order was already sent to Delivery (see `revertLocked`).
  [PRODUCTION_FILE_STATUS.COMPLETED]: [PRODUCTION_FILE_STATUS.IN_TERMINATION],
};

export default function ProductionFileRow({
  title,
  fileName,
  url,
  previewUrl,
  sizeBytes,
  status,
  statusTone,
  statusLabel,
  updating = false,
  onChangeStatus,
  // Files of another operator/area: visible (with their live status) but never actionable. No URL is available.
  readOnly = false,
  readOnlyNote = "",
  // The order was already sent to Delivery: completed files can no longer be reverted.
  revertLocked = false,
  // Sales follows the production status of its own order's files: visible and downloadable, never changeable.
  statusLocked = false,
  children,
}) {
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState("");
  const sizeValue = Number(sizeBytes);
  const size = Number.isFinite(sizeValue) && sizeValue > 0 ? formatFileSize(sizeValue) : "";
  const isCompleted = status === PRODUCTION_FILE_STATUS.COMPLETED;
  const allowed = statusLocked || (isCompleted && revertLocked) ? [] : (ALLOWED_TARGETS[status] || []);

  const handleDownload = async (event) => {
    if (!requiresOrderAssetGateway(url)) return;
    event.preventDefault();
    if (opening) return;
    setOpening(true);
    setOpenError("");
    try {
      await openOrderAssetUrl({ url, fileName, download: true });
    } catch (error) {
      setOpenError(error?.message || "No se pudo descargar el archivo. Inténtalo nuevamente.");
    } finally {
      setOpening(false);
    }
  };

  return (
    <article
      className={`pp-file-row${readOnly ? " is-readonly" : ""}${statusLocked ? " is-status-locked" : ""}`}
      data-status={statusTone}
      aria-busy={opening || updating || undefined}
      aria-disabled={readOnly || undefined}
    >
      {readOnly
        ? <span className="pp-file-row__placeholder" aria-hidden="true"><Icons.File /></span>
        : <OrderFileThumbnail key={previewUrl || url} url={previewUrl || url} name={fileName} sizeBytes={sizeBytes} />}
      <div className="pp-file-row__content">
        <div className="pp-file-row__head">
          <strong className="pp-file-row__title" title={fileName || undefined}>{title}</strong>
          {size && <span className="pp-file-row__size">{size}</span>}
        </div>
        {readOnly && readOnlyNote && <span className="pp-file-row__owner">{readOnlyNote}</span>}
        <span className="pp-file-row__current">
          <span className={`pp-file-status-marker pp-file-status--${statusTone}`} aria-hidden="true" />
          <span>Estado actual: {statusLabel}</span>
        </span>
        <div className="pp-file-row__status">
          <span className="pp-file-row__status-label">Estado del archivo</span>
          <div className="pp-file-row__segments" role="group" aria-label={`Estado de ${title}`}>
            {STATUS_STEPS.map((step) => {
              const selected = status === step.status;
              const canPick = !readOnly && !selected && allowed.includes(step.status);
              return (
                <button
                  key={step.status}
                  type="button"
                  className={`pp-file-row__segment pp-file-row__segment--${step.status}`}
                  aria-pressed={selected}
                  title={canPick ? step.actionTitle : undefined}
                  disabled={updating || !canPick}
                  onClick={() => onChangeStatus?.(step.status)}
                >
                  {step.label}
                </button>
              );
            })}
          </div>
          {isCompleted && revertLocked && !readOnly && <span className="pp-file-row__locked">Completado · enviada a Entrega, no se puede revertir</span>}
        </div>
        {openError && <span className="pp-file-row__error" role="alert">{openError}</span>}
        {children}
      </div>
      {readOnly && (
        <span
          className="pp-file-row__download is-disabled"
          role="img"
          aria-label={`Descarga no disponible: ${title} es de otra área`}
          title="Archivo de otra área"
        >
          <Icons.Download />
        </span>
      )}
      {!readOnly && url && (
        <a
          href={url}
          onClick={handleDownload}
          target="_blank"
          rel="noopener noreferrer"
          className="pp-file-row__download"
          title="Descargar"
          aria-label={opening ? `Preparando descarga de ${title}` : `Descargar ${title}`}
          aria-disabled={opening || undefined}
        >
          <Icons.Download />
        </a>
      )}
    </article>
  );
}
