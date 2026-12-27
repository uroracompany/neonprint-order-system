// The first look of a file: its image, the first page of a PDF, or its extension when the browser cannot draw it.
import { useEffect, useState } from "react";
import { useRetry } from "../../hooks/useRetry";
import { usePdfThumbnail } from "../../hooks/usePdfThumbnail";
import { useSecureFileUrl } from "../../hooks/useSecureFileUrl";
import { getThumbnailKind, isTooLargeForRemoteThumbnail } from "../../utils/fileThumbnail";
import "./OrderFileThumbnail.css";

export default function OrderFileThumbnail({ url, name = "Archivo", className = "", sizeBytes }) {
  // Formats the browser cannot draw (AI, PSD, CDR...) show their extension: requesting a URL would only download
  // the whole original into an <img> that fails. PDFs have no light server preview, so a large one is skipped too.
  const kind = getThumbnailKind(name);
  const drawable = kind !== "unsupported" && !(kind === "pdf" && isTooLargeForRemoteThumbnail({ url, sizeBytes }));
  const { resolvedUrl, loading, error, refresh } = useSecureFileUrl(drawable ? url : null, { variant: "preview" });
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => { setImageFailed(false); }, [resolvedUrl]);
  const isPdf = /\.pdf$/i.test(name);
  const canShow = Boolean(resolvedUrl) && !error && !imageFailed;
  const pdf = usePdfThumbnail(isPdf && canShow ? resolvedUrl : null, isPdf ? url : null);
  const imageSrc = isPdf ? pdf.image : (canShow ? resolvedUrl : null);
  useRetry(drawable && !loading && Boolean(error || imageFailed), refresh);
  const busy = loading || (isPdf && canShow && pdf.loading);
  return <div className={`designer-file-thumbnail ${className}`}>
    {busy && <span className="designer-file-skeleton" aria-label="Cargando vista previa" />}
    {imageSrc && <img src={imageSrc} alt={name} loading="lazy" onError={() => setImageFailed(true)} />}
    {!busy && !imageSrc && <span className="designer-file-type">{name.split(".").pop()?.toUpperCase() || "FILE"}</span>}
  </div>;
}
