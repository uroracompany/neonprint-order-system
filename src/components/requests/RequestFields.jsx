// Where what the client asked for is written, with the photos they sent: they are chosen, dropped anywhere in the window or
// pasted, also while writing. `draft`: useRequestDraft.
import { useId } from "react";
import BoardNote from "../workbench/BoardNote";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import DropField from "../workbench/orderforms/DropField";
import FilePicture from "../workbench/orderforms/FilePicture";
import { MAX_REQUEST_PHOTOS } from "../../hooks/useRequestDraft";
import "./requests.css";

const describe = ({ status, progress }) => {
  if (status === "failed") return "No subió";
  if (status === "done") return <BoardIcon name="check" size={16} strokeWidth={3} />;
  return progress === null ? "Subiendo…" : `${progress}%`;
};

export default function RequestFields({ draft, label, optional = false, disabled = false, inputRef }) {
  const { text, setText, photos, addPhotos, removePhoto, error } = draft;
  const id = useId();
  const onPaste = (event) => {
    const { files } = event.clipboardData;
    if (!files.length || disabled) return;
    event.preventDefault();
    void addPhotos(files);
  };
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
        onPaste={onPaste}
      />
      <DropField
        kind="photos"
        multiple
        wholeWindow
        disabled={disabled}
        onFiles={(files) => addPhotos(files)}
        chosen={(choose) => (
          <div className="rq-photos">
            {photos.map((photo) => (
              <div key={photo.key} className="rq-photo" data-status={photo.status} title={photo.file.name}>
                <FilePicture file={photo.file} />
                {photo.status !== "queued" && <small role="status">{describe(photo)}</small>}
                {!disabled && (
                  <button type="button" aria-label={`Quitar ${photo.file.name}`} onClick={() => removePhoto(photo.key)}><BoardIcon name="close" size={13} strokeWidth={3} /></button>
                )}
              </div>
            ))}
            {photos.length < MAX_REQUEST_PHOTOS && (
              <button type="button" className="of-soft rq-add" disabled={disabled} onClick={choose}><BoardIcon name="image" size={17} />Agregar fotos</button>
            )}
          </div>
        )}
      />
      {error && <BoardNote>{error}</BoardNote>}
    </div>
  );
}
