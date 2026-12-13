import { useEffect, useRef, useState } from "react";
import { useSecureFileUrl } from "../../hooks/useSecureFileUrl";
import { requiresOrderAssetGateway } from "../../utils/fileAccess";
import { getDesignerPreviewKind } from "./designerAssetPreviewUtils";

export default function DesignerAssetPreview({ asset, onReview, delayMs = 350, children }) {
  const [visible, setVisible] = useState(false);
  const [localUrl, setLocalUrl] = useState("");
  const [mediaReady, setMediaReady] = useState(false);
  const [mediaFailed, setMediaFailed] = useState(false);
  const timerRef = useRef(null);
  const kind = getDesignerPreviewKind(asset);

  useEffect(() => {
    if (!visible || !asset?.file || asset?.url) return undefined;
    const objectUrl = URL.createObjectURL(asset.file);
    setLocalUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
      setLocalUrl("");
    };
  }, [asset?.file, asset?.url, visible]);

  const sourceUrl = asset?.url || localUrl;
  const managed = Boolean(sourceUrl && requiresOrderAssetGateway(sourceUrl));
  const variant = kind === "unsupported" ? "original" : "preview";
  const secure = useSecureFileUrl(visible && managed ? sourceUrl : null, { download: false, variant });
  const previewUrl = managed ? secure.resolvedUrl : sourceUrl;

  const scheduleOpen = () => {
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setMediaReady(false);
      setMediaFailed(false);
      setVisible(true);
    }, delayMs);
  };
  const close = () => {
    window.clearTimeout(timerRef.current);
    setVisible(false);
  };
  const handleReview = () => {
    close();
    onReview?.();
  };
  const handleActionClickCapture = (event) => {
    const reviewAction = event.target.closest?.('.fc-file-action[aria-label^="Revisar archivo"]');
    if (!reviewAction) return;
    event.stopPropagation();
    handleReview();
  };

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  return (
    <div
      className="designer-file-preview-anchor"
      onMouseEnter={scheduleOpen}
      onMouseLeave={close}
      onFocusCapture={scheduleOpen}
      onClickCapture={handleActionClickCapture}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onKeyDown={(event) => { if (event.key === "Escape") close(); }}
    >
      {children}
      {visible && (
        <div className="designer-file-preview-popover" role="group" aria-label={`Vista previa de ${asset?.name || "archivo"}`}>
          {kind === "unsupported" ? (
            <div className="designer-file-preview-fallback">
              <strong>{asset?.name || "Archivo"}</strong>
              <span>Vista previa no disponible</span>
            </div>
          ) : secure.loading ? (
            <div className="designer-file-preview-loading" role="status">Preparando vista previa…</div>
          ) : secure.error || !previewUrl || mediaFailed ? (
            <div className="designer-file-preview-fallback" role="status">No se pudo cargar la vista previa</div>
          ) : kind === "image" ? (
            <img
              src={previewUrl}
              alt={`Vista previa de ${asset?.name || "archivo"}`}
              loading="lazy"
              onLoad={() => setMediaReady(true)}
              onError={() => setMediaFailed(true)}
              className={mediaReady ? "is-ready" : "is-loading"}
            />
          ) : (
            <iframe
              src={previewUrl}
              title={`Vista previa de ${asset?.name || "archivo"}`}
              loading="lazy"
              onLoad={() => setMediaReady(true)}
              onError={() => setMediaFailed(true)}
            />
          )}
          <button type="button" className="designer-file-preview-review" onClick={handleReview}>
            Revisar archivo
          </button>
        </div>
      )}
    </div>
  );
}
