// Window of the order boards: a card in the centre, or with `side` a panel attached to the right edge. `stage` gives its
// clip the colour of a stage. On a phone the card rises from the bottom and the panel takes the whole screen.
import { useId, useRef } from "react";
import { createPortal } from "react-dom";
import useModalLayer from "../../hooks/useModalLayer";
import BoardIcon from "./orderboard/BoardIcon";
import "./orderboard/OrderBoard.css";
import "./BoardWindow.css";
import "./BoardForm.css";

export default function BoardWindow({
  onClose,
  title,
  eyebrow,
  subtitle,
  // What the window is for, read out when it opens.
  description,
  lead,
  headerActions,
  top,
  footer,
  stage,
  side = false,
  // Room for two columns or for images.
  wide = false,
  // Opens over the older side panels of the other sections.
  onTop = false,
  // While something is being saved the window stays open.
  busy = false,
  closeOnBackdrop = true,
  // The field to start in; without it the focus goes to the window itself, so no button looks chosen.
  initialFocusRef,
  children,
}) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef(null);
  const pressedBackdropRef = useRef(false);
  const close = () => {
    if (!busy) onClose();
  };
  useModalLayer({ open: true, onEscape: close, dialogRef, initialFocusRef: initialFocusRef || dialogRef });

  // Selecting text and letting go outside the window must not close it: the press has to start on the backdrop too.
  const isBackdrop = (event) => event.target === event.currentTarget;
  const onBackdropClick = (event) => {
    if (closeOnBackdrop && pressedBackdropRef.current && isBackdrop(event)) close();
  };

  return createPortal(
    <div
      className={`ob-root bw${side ? " bw--side" : ""}${wide ? " bw--wide" : ""}${onTop ? " bw--top" : ""}`}
      onPointerDown={(event) => { pressedBackdropRef.current = isBackdrop(event); }}
      onClick={onBackdropClick}
    >
      <section
        ref={dialogRef}
        className="bw-window"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        aria-busy={busy || undefined}
        data-stage={stage}
        tabIndex={-1}
      >
        <div className="bw-head">
          {lead}
          <div className="bw-head__copy">
            {eyebrow && <p>{eyebrow}</p>}
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {headerActions}
          <button type="button" className="bw-close" aria-label="Cerrar" disabled={busy} onClick={close}>
            <BoardIcon name="close" strokeWidth={2.4} />
          </button>
        </div>
        {top}
        {(description || children) && (
          <div className="bw-body">
            {description && <p id={descriptionId} className="bw-muted">{description}</p>}
            {children}
          </div>
        )}
        {footer && <div className="bw-foot">{footer}</div>}
      </section>
    </div>,
    document.body,
  );
}
