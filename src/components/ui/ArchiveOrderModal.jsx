import { useId, useRef } from "react";
import useModalLayer from "../../hooks/useModalLayer";
import { Icons } from "../../utils/icons";
import "./ArchiveOrderModal.css";

export default function ArchiveOrderModal({
  open,
  onClose,
  onConfirm,
  order,
  loading,
  title = "Archivar orden",
  confirmText = "Archivar orden",
  cancelText = "Cancelar",
  children,
  className = "",
  variant = "archive",
  loadingText,
  confirmIcon,
}) {
  const titleId = useId();
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const isOpen = Boolean(open && order);
  useModalLayer({ open: isOpen, onEscape: () => { if (!loading) onClose(); }, dialogRef, initialFocusRef: cancelRef });
  if (!isOpen) return null;

  const isDanger = variant === "danger";
  const stripeClass = `archive-modal-stripe${isDanger ? " danger" : ""}`;
  const btnClass = `archive-btn ${isDanger ? "archive-btn-danger" : "archive-btn-primary"}`;

  return (
    <div className="archive-modal-overlay" onClick={onClose}>
      <div ref={dialogRef} className={`archive-modal ${className}`.trim()} role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.stopPropagation()}>
        <div className={stripeClass} />
        <div className="archive-modal-header">
          <div className="archive-modal-title">
            <h3 id={titleId}>{title}</h3>
          </div>
          <button type="button" className="archive-modal-close" aria-label="Cerrar" onClick={onClose}>
            <Icons.Close />
          </button>
        </div>
        <div className="archive-modal-body">
          {children || (
            <>
              <p>
                ¿Deseas archivar la orden{" "}
                <strong>
                  #{order.id?.slice(0, 8).toUpperCase()}
                </strong>
                ?
              </p>
              <p className="archive-modal-hint">
                Las órdenes archivadas no se mostrarán en la vista principal.
              </p>
            </>
          )}
        </div>
        <div className="archive-modal-footer">
          <button ref={cancelRef} type="button" className="archive-btn archive-btn-secondary" onClick={onClose} disabled={loading}>
            {cancelText}
          </button>
          <button className={btnClass} onClick={onConfirm} disabled={loading}>
            {loading ? (
              <>
                <span className="archive-btn-spinner" />
                {loadingText || (isDanger ? "Eliminando..." : "Archivando...")}
              </>
            ) : (
              <>
                {confirmIcon || (isDanger ? <Icons.Trash /> : <Icons.Archive />)}
                {confirmText}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
