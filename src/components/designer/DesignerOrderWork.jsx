// The work of the order. While nobody has written it, the field is already open.
import { useState } from "react";
import BoardNote from "../workbench/BoardNote";
import OrderPanelPart from "../workbench/orderpanel/OrderPanelPart";

const MAX_LENGTH = 5000;

// `draft`: what is being written, or null. `onSave(text)` answers "" or why it could not be saved.
export default function DesignerOrderWork({ order, editable, draft, onDraft, onSave, partRef }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const description = String(order.description || "").trim();
  const isWriting = editable && (draft !== null || !description);
  const text = draft ?? description;
  const details = [order.material, order.termination_type].map((value) => String(value || "").trim()).filter(Boolean).join(" · ");

  const save = async () => {
    setSaving(true);
    setError("");
    const problem = await onSave(text.trim());
    setSaving(false);
    setError(problem);
    if (!problem) onDraft(null);
  };
  const cancel = () => {
    setError("");
    onDraft(null);
  };

  return (
    <OrderPanelPart
      ref={partRef}
      title="Trabajo"
      aside={editable && !isWriting && <button type="button" className="bw-link" onClick={() => onDraft(description)}>Cambiar</button>}
    >
      {isWriting ? (
        <>
          <textarea
            className="bw-input bw-textarea"
            aria-label="Descripción del trabajo"
            placeholder="Qué se va a hacer, medidas y material"
            maxLength={MAX_LENGTH}
            value={text}
            disabled={saving}
            onChange={(event) => onDraft(event.target.value)}
          />
          {error && <BoardNote>{error}</BoardNote>}
          <div className="sp-part__buttons">
            {description && <button type="button" className="sp-soft" disabled={saving} onClick={cancel}>Volver</button>}
            <button type="button" className="sp-save" disabled={saving || !text.trim() || text.trim() === description} onClick={save}>
              {saving ? "Guardando…" : "Guardar descripción"}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className={description ? "sp-work__text" : "bw-muted"}>{description || "Sin descripción."}</p>
          {details && <p className="bw-muted">{details}</p>}
        </>
      )}
    </OrderPanelPart>
  );
}
