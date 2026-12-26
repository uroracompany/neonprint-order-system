// A file that is chosen now and uploaded later: the box to drop it and, once it is chosen, the file in one line.
// `kind`: the one of DropField.
import { formatFileSize } from "../../utils/uploadOrderAsset";
import DropField from "../workbench/orderforms/DropField";
import FilePicture from "../workbench/orderforms/FilePicture";
import "./express.css";

export default function PickedFile({ kind, label, file, disabled = false, onChange }) {
  const chosen = (openFiles) => (
    <div className="ex-file">
      <FilePicture file={file} />
      <span><b>{file.name}</b><small>{formatFileSize(file.size)}</small></span>
      <button type="button" className="of-soft" disabled={disabled} onClick={openFiles}>Cambiar</button>
    </div>
  );
  return (
    <div className="bw-field">
      <span className="bw-label">{label}</span>
      <DropField kind={kind} low disabled={disabled} chosen={file ? chosen : null} onFiles={([next]) => next && onChange(next)} />
    </div>
  );
}
