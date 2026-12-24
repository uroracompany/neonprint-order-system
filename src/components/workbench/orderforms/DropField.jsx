// Where files are chosen, dropped or pasted. `mode` is "image" or "attachment" (utils/fileValidation.js checks the type).
// With `scopeRef` a file dropped anywhere in that element counts too. `chosen` is what there is already, { picture, name,
// detail }, with its button to change it; dropping or pasting another file works over it too. `tile` leaves only the icon,
// to go beside other pictures.
import { useRef } from "react";
import FileUploadZone from "../../ui/FileUploadZone";
import BoardIcon from "../orderboard/BoardIcon";
import "./OrderForms.css";

export default function DropField({ label, hint, icon = "upload", mode = "attachment", multiple = false, disabled = false, scopeRef, pasteAnywhere = false, chosen = null, tile = false, onFiles }) {
  const inputRef = useRef(null);
  const choose = () => inputRef.current?.click();
  return (
    <FileUploadZone
      variant="plain"
      mode={mode}
      multiple={multiple}
      replaceMode={!multiple}
      disabled={disabled}
      inputRef={inputRef}
      dropScopeRef={scopeRef}
      pasteAnywhere={pasteAnywhere}
      aria-label={label}
      onFilesAccepted={onFiles}
    >
      {chosen ? (
        <div className="of-chosen-file">
          {chosen.picture}
          <span><b>{chosen.name}</b><small>{chosen.detail}</small></span>
          <button type="button" className="of-soft" disabled={disabled} onClick={choose}>Cambiar</button>
        </div>
      ) : (
        <button type="button" className="of-drop" aria-label={tile ? label : undefined} disabled={disabled} onClick={choose}>
          <BoardIcon name={icon} size={24} strokeWidth={2} />
          {!tile && <span>{label}{hint && <small>{hint}</small>}</span>}
        </button>
      )}
    </FileUploadZone>
  );
}
