// The work of the order. The field is always open and is saved by itself when the person leaves it.
import { useEffect, useRef, useState } from "react";
import { useKeptState } from "../../hooks/useKeptState";
import BoardNote from "../workbench/BoardNote";
import OrderPageCard from "../workbench/orderpage/OrderPageCard";

const MAX_LENGTH = 5000;

// `draft`: what is being written, or null. `onSave(text)` answers "" or why it could not be saved.
export default function DesignerOrderWork({ order, editable, draft, onDraft, onSave, partRef }) {
  const [isWriting, setIsWriting] = useState(false);
  // Also if the person leaves and comes back while it is being saved.
  const [saving, setSaving] = useKeptState(`${order.id}/description-saving`, false);
  const [hasSaved, setHasSaved] = useState(false);
  const [error, setError] = useState("");
  const description = String(order.description || "").trim();
  const text = draft ?? description;
  const isChanged = draft !== null && draft.trim() !== description;
  const canSave = editable && isChanged && Boolean(text.trim()) && !saving;

  const save = async () => {
    setSaving(true);
    setError("");
    const problem = await onSave(text.trim());
    // What was written meanwhile stays, and is saved next.
    if (!problem) onDraft((current) => (current === text ? null : current));
    setSaving(false);
    setHasSaved(!problem);
    setError(problem);
  };
  const latestRef = useRef({});
  useEffect(() => { latestRef.current = { canSave, save }; });
  useEffect(() => {
    if (canSave && !isWriting && !error) void latestRef.current.save();
  }, [canSave, error, isWriting]);
  // The back button of the browser takes the field away without leaving it.
  useEffect(() => () => {
    if (latestRef.current.canSave) void latestRef.current.save();
  }, []);

  let status = "";
  if (saving) status = "Guardando…";
  else if (isChanged) status = isWriting ? "Se guarda solo" : "Sin guardar";
  else if (hasSaved) status = "Guardado";
  const details = [order.material, order.termination_type].map((value) => String(value || "").trim()).filter(Boolean).join(" · ");

  return (
    <OrderPageCard ref={partRef} note title="Trabajo" aside={<small role="status">{status}</small>}>
      {editable ? (
        <textarea
          className="bw-input bw-textarea op-text"
          aria-label="Descripción del trabajo"
          placeholder="Qué se va a hacer, medidas y material"
          maxLength={MAX_LENGTH}
          value={text}
          onChange={(event) => {
            setError("");
            onDraft(event.target.value);
          }}
          onFocus={() => setIsWriting(true)}
          onBlur={() => setIsWriting(false)}
        />
      ) : <p className={description ? "op-read" : "bw-muted"}>{description || "Sin descripción."}</p>}
      {details && <p className="bw-muted">{details}</p>}
      {error && <BoardNote action={{ label: "Reintentar", onClick: save, disabled: saving }}>{error}</BoardNote>}
    </OrderPageCard>
  );
}
