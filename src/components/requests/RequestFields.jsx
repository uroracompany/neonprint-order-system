// Where what the client asked for is written, with the photos they sent. `draft`: useRequestDraft.
import { useId } from "react";
import DraftFiles from "./DraftFiles";

export default function RequestFields({ draft, label, optional = false, disabled = false, inputRef }) {
  const { text, setText, photos } = draft;
  const id = useId();
  return (
    <div className="bw-field">
      <label className="bw-label" htmlFor={id}>{optional ? `${label} (opcional)` : label}</label>
      <textarea
        id={id}
        ref={inputRef}
        className="bw-input bw-textarea"
        placeholder="Producto, medida, cantidad…"
        maxLength={2000}
        value={text}
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
        onPaste={photos.onPaste}
      />
      <DraftFiles draft={photos} disabled={disabled} />
    </div>
  );
}
