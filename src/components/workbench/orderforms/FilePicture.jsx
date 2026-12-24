// The picture of a file that is still on the person's computer, or its extension when the browser cannot draw it.
import { useEffect, useState } from "react";
import { getFileExtension } from "../../../utils/fileValidation";
import "./OrderForms.css";

export default function FilePicture({ file }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setFailed(false);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return (
    <span className="of-picture">
      {url && !failed ? <img src={url} alt="" onError={() => setFailed(true)} /> : getFileExtension(file.name).toUpperCase()}
    </span>
  );
}
