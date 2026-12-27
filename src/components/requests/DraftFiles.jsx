// The files that go with what is being written: they are chosen, dropped anywhere in the window or pasted. `draft`: useFileDraft.
// `kind`: of DropField. `addLabel`: the button that opens them.
import BoardNote from "../workbench/BoardNote";
import BoardIcon from "../workbench/orderboard/BoardIcon";
import DropField from "../workbench/orderforms/DropField";
import FilePicture from "../workbench/orderforms/FilePicture";
import "./requests.css";

const describe = ({ status, progress }) => {
  if (status === "failed") return "No subió";
  if (status === "done") return <BoardIcon name="check" size={16} strokeWidth={3} />;
  return progress === null ? "Subiendo…" : `${progress}%`;
};

export default function DraftFiles({ draft, kind = "photos", addLabel = "Agregar fotos", disabled = false }) {
  const { files, max, add, remove, error } = draft;
  return (
    <>
      <DropField
        kind={kind}
        multiple
        wholeWindow
        disabled={disabled}
        onFiles={(chosen) => add(chosen)}
        chosen={(choose) => (
          <div className="rq-photos">
            {files.map((item) => (
              <div key={item.key} className="rq-photo" data-status={item.status} title={item.file.name}>
                <FilePicture file={item.file} />
                {item.status !== "queued" && <small role="status">{describe(item)}</small>}
                {!disabled && (
                  <button type="button" aria-label={`Quitar ${item.file.name}`} onClick={() => remove(item.key)}><BoardIcon name="close" size={13} strokeWidth={3} /></button>
                )}
              </div>
            ))}
            {files.length < max && (
              <button type="button" className="of-soft rq-add" disabled={disabled} onClick={choose}><BoardIcon name="image" size={17} />{addLabel}</button>
            )}
          </div>
        )}
      />
      {error && <BoardNote>{error}</BoardNote>}
    </>
  );
}
