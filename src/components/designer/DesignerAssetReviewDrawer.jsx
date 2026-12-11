import { useEffect, useState } from "react";
import { Modal } from "../orders/CreateOrderModal";
import { useSecureFileUrl } from "../../hooks/useSecureFileUrl";
import { requiresOrderAssetGateway } from "../../utils/fileAccess";
import { getDesignerPreviewKind } from "./designerAssetPreviewUtils";

export default function DesignerAssetReviewDrawer({ asset, onClose }) {
  const [mediaState, setMediaState] = useState("resolving");
  const [retryNonce, setRetryNonce] = useState(0);
  const [originalOpenError, setOriginalOpenError] = useState(false);
  const managed = Boolean(asset?.url && requiresOrderAssetGateway(asset.url));
  const kind = getDesignerPreviewKind(asset);
  const variant = kind === "unsupported" ? "original" : "preview";
  const secure = useSecureFileUrl(managed ? asset?.url : null, { download: false, variant });
  const sourceUrl = managed ? secure.resolvedUrl : asset?.url;

  useEffect(() => {
    setMediaState("resolving");
  }, [asset?.url]);

  useEffect(() => {
    if (!asset?.url) setMediaState("error");
    else if (secure.loading) setMediaState("resolving");
    else if (secure.error) setMediaState("error");
    else if (sourceUrl && kind !== "unsupported") setMediaState("loading-media");
    else if (sourceUrl) setMediaState("ready");
  }, [asset?.url, kind, secure.error, secure.loading, sourceUrl]);

  const retry = () => {
    setMediaState("resolving");
    setOriginalOpenError(false);
    setRetryNonce((value) => value + 1);
    if (managed) secure.refresh();
    else setMediaState("loading-media");
  };

  const openOriginal = () => {
    setOriginalOpenError(false);
    if (managed) {
      secure.openInNewTab(asset?.name).catch(() => setOriginalOpenError(true));
      return;
    }
    if (!sourceUrl || !window.open(sourceUrl, "_blank", "noopener,noreferrer")) {
      setOriginalOpenError(true);
    }
  };

  const showError = mediaState === "error";
  return (
    <Modal
      open
      onClose={onClose}
      title={asset?.name || "Vista previa"}
      wide
      stickyHeader
      hideStripe
      closeOnBackdrop
      closeOnEscape
      className="designer-asset-review-drawer"
      overlayClassName="designer-asset-review-drawer-overlay"
    >
      <div className="designer-asset-review-content" aria-live="polite" aria-busy={mediaState === "resolving" || mediaState === "loading-media"}>
        {(mediaState === "resolving" || mediaState === "loading-media") && (
          <div className="designer-asset-review-skeleton" role="status">Cargando vista previa…</div>
        )}
        {showError && (
          <div className="designer-asset-review-error" role="alert">
            <p>No se pudo cargar este archivo.</p>
            <button type="button" onClick={retry}>Reintentar</button>
            {originalOpenError && <p className="designer-asset-review-open-error">No se pudo abrir el archivo original.</p>}
            {managed && (kind === "image" || kind === "pdf") && (
              <button type="button" className="designer-asset-review-original" onClick={openOriginal}>
                Abrir original
              </button>
            )}
          </div>
        )}
        {sourceUrl && !secure.loading && !secure.error && kind === "image" && (
          <>
            <img
              key={retryNonce}
              src={sourceUrl}
              alt={`Vista previa de ${asset?.name || "archivo"}`}
              className={mediaState === "ready" ? "is-ready" : "is-loading"}
              onLoad={() => setMediaState("ready")}
              onError={() => setMediaState("error")}
            />
            <button type="button" className="designer-asset-review-original" onClick={openOriginal}>
              Abrir original
            </button>
            {originalOpenError && <p className="designer-asset-review-open-error" role="alert">No se pudo abrir el archivo original.</p>}
          </>
        )}
        {sourceUrl && !secure.loading && !secure.error && kind === "pdf" && (
          <iframe
            key={retryNonce}
            src={sourceUrl}
            title={`Vista previa de ${asset?.name || "archivo"}`}
            onLoad={() => setMediaState("ready")}
            onError={() => setMediaState("error")}
          />
        )}
        {sourceUrl && !secure.loading && !secure.error && kind === "unsupported" && (
          <a href={sourceUrl} target="_blank" rel="noopener noreferrer">Abrir {asset?.name || "archivo"}</a>
        )}
      </div>
    </Modal>
  );
}
