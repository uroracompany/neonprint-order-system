import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import useModalLayer from "../../hooks/useModalLayer";
import { Icons } from "../../utils/icons";

export default function Modal({
  open,
  onClose,
  title,
  children,
  wide,
  stickyHeader = false,
  className = "",
  bodyClassName = "",
  bodyOverlay = null,
  footerClassName = "",
  closeOnBackdrop = false,
  closeOnEscape = false,
  hideStripe = false,
  overlayClassName = "",
  headerContent = null,
  headerActions = null,
  footer = null,
  returnFocusFallback = null,
}) {
  const titleId = useId();
  const modalRef = useRef(null);
  const closeButtonRef = useRef(null);

  useModalLayer({
    open,
    onEscape: closeOnEscape ? () => onClose?.() : undefined,
    dialogRef: modalRef,
    initialFocusRef: closeButtonRef,
    returnFocusFallback,
  });

  if (!open) return null;

  const handleBackdropClick = (event) => {
    if (closeOnBackdrop && event.target === event.currentTarget) onClose?.();
  };

  const modalElement = (
    <div className={`ps-modal-overlay ${overlayClassName}`.trim()} onClick={handleBackdropClick}>
      <div
        ref={modalRef}
        className={`ps-modal ${wide ? "wide" : "narrow"} ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        {!hideStripe && <div className="ps-modal-stripe" aria-hidden="true" />}
        <div className={`ps-modal-header ${stickyHeader ? "is-sticky" : ""}`}>
          {headerContent ? (
            <div className="ps-modal-header-custom" id={titleId}>{headerContent}</div>
          ) : (
            <span id={titleId} className="ps-modal-title">{title}</span>
          )}
          {headerActions && <div className="ps-modal-header-actions">{headerActions}</div>}
          <button ref={closeButtonRef} type="button" className="ps-modal-close" onClick={() => onClose?.()} aria-label="Cerrar modal"><Icons.Close /></button>
        </div>
        <div className={`ps-modal-body ${bodyClassName}`.trim()}>
          {bodyOverlay}
          {children}
        </div>
        {footer && <div className={`ps-modal-footer ${footerClassName}`.trim()}>{footer}</div>}
      </div>
    </div>
  );

  return createPortal(modalElement, document.body);
}
