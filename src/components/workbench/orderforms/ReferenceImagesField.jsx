// The images the client sent, in the form of an order: the saved ones, the new ones and where to add more.
import { useId, useState } from "react";
import { getFileNameFromUrl } from "../../../utils/constants";
import { REF_IMAGE_CONFIG, canDecodeAsImage, validateReferenceImages } from "../../../utils/imageValidation";
import OrderFileThumbnail from "../../orders/OrderFileThumbnail";
import BoardNote from "../BoardNote";
import BoardIcon from "../orderboard/BoardIcon";
import DropField from "./DropField";
import FilePicture from "./FilePicture";

const LIMIT = REF_IMAGE_CONFIG.MAX_COUNT;

// `savedUrls`: the ones the order already has, which cannot be taken away. `files`: the ones chosen now.
export default function ReferenceImagesField({ savedUrls, files, disabled = false, onChange }) {
  const labelId = useId();
  const [error, setError] = useState("");
  const count = savedUrls.length + files.length;

  const add = async (chosen) => {
    const checks = await Promise.all(chosen.map(canDecodeAsImage));
    const next = [...files, ...chosen.filter((_, index) => checks[index].valid)];
    const problems = checks.flatMap((check, index) => (check.valid ? [] : [`${chosen[index].name}: ${check.error}`]));
    const { valid, errors } = validateReferenceImages(next);
    if (savedUrls.length + next.length > LIMIT) problems.push(`Caben ${LIMIT} imágenes por orden.`);
    else if (valid) onChange(next);
    else problems.push(...errors);
    setError(problems.join(" "));
  };

  const renderDrop = (look) => <DropField mode="image" multiple label="Agregar imágenes" disabled={disabled} onFiles={add} {...look} />;

  return (
    <div className="bw-field" role="group" aria-labelledby={labelId}>
      <span className="bw-label" id={labelId}>Referencias del cliente <small>{count} de {LIMIT}</small></span>
      {count > 0 && (
        <ul className="of-pictures">
          {savedUrls.map((url) => <li key={url}><OrderFileThumbnail className="of-picture" url={url} name={getFileNameFromUrl(url)} /></li>)}
          {files.map((file) => (
            <li key={`${file.name}-${file.size}-${file.lastModified}`}>
              <FilePicture file={file} />
              <button type="button" aria-label={`Quitar ${file.name}`} disabled={disabled} onClick={() => onChange(files.filter((item) => item !== file))}>
                <BoardIcon name="close" size={13} strokeWidth={3} />
              </button>
            </li>
          ))}
          {count < LIMIT && <li>{renderDrop({ icon: "plus", tile: true })}</li>}
        </ul>
      )}
      {count === 0 && renderDrop({ icon: "image", hint: `Hasta ${LIMIT} por orden` })}
      {error && <BoardNote>{error}</BoardNote>}
    </div>
  );
}
