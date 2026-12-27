import { useEffect, useRef, useState } from "react";
import Modal from "../ui/Modal";
import { useSecureFileUrl } from "../../hooks/useSecureFileUrl";
import { requiresOrderAssetGateway } from "../../utils/fileAccess";
import { shortenFileName } from "../../utils/fileValidation";
import { getDesignerPreviewKind } from "./designerAssetPreviewUtils";
import "./DesignerAssetReviewDrawer.css";

function getCenteredFrameSize(width, height) {
  const naturalWidth = Number(width) || 3;
  const naturalHeight = Number(height) || 4;
  const maxWidth = Math.max(180, Math.min(680, window.innerWidth - 96));
  const maxHeight = Math.max(180, Math.min(520, window.innerHeight - 170));
  const scale = Math.min(maxWidth / naturalWidth, maxHeight / naturalHeight);

  return {
    width: Math.max(1, Math.round(naturalWidth * scale)),
    height: Math.max(1, Math.round(naturalHeight * scale)),
  };
}

export default function DesignerAssetReviewDrawer({ asset, onClose, centered = false }) {
  const [mediaState, setMediaState] = useState("resolving");
  const [retryNonce, setRetryNonce] = useState(0);
  const [fallbackToOriginal, setFallbackToOriginal] = useState(false);
  const [fallbackPending, setFallbackPending] = useState(false);
  const [originalOpenError, setOriginalOpenError] = useState(false);
  const [centeredFrameSize, setCenteredFrameSize] = useState({ width: 420, height: 560 });
  const [skipPreResolved, setSkipPreResolved] = useState(false);
  // The address already on screen: an image that the browser had can load before the effect that says it is loading.
  const loadedUrlRef = useRef(null);
  const managed = Boolean(asset?.url && requiresOrderAssetGateway(asset.url));
  const kind = getDesignerPreviewKind(asset);
  // The caller may hand over the signed URL its own thumbnail already loaded (the voucher). Reusing it skips a
  // second /api/files round trip and, above all, a second download of the image: a fresh signed URL is a new URL.
  const preResolvedUrl = centered && kind === "image" && !skipPreResolved && asset?.resolvedUrl ? asset.resolvedUrl : null;
  const variant = asset?.variant === "original" || kind === "unsupported" || fallbackToOriginal ? "original" : "preview";
  const secure = useSecureFileUrl(managed && !preResolvedUrl ? asset?.url : null, { download: false, variant });
  const sourceUrl = preResolvedUrl || (managed ? secure.resolvedUrl : asset?.url);

  useEffect(() => {
    if (!centered || kind !== "image") return undefined;
    const updateFrameSize = () => {
      setCenteredFrameSize(getCenteredFrameSize(asset?.width, asset?.height));
    };

    updateFrameSize();
    window.addEventListener("resize", updateFrameSize);
    return () => window.removeEventListener("resize", updateFrameSize);
  }, [asset?.height, asset?.width, centered, kind]);

  useEffect(() => {
    setMediaState("resolving");
    setFallbackToOriginal(false);
    setFallbackPending(false);
  }, [asset?.url]);

  useEffect(() => {
    if (!asset?.url) setMediaState("error");
    else if (secure.loading) {
      setMediaState("resolving");
      setFallbackPending(false);
    }
    else if (secure.error && variant === "preview") {
      setFallbackToOriginal(true);
      setFallbackPending(true);
      setMediaState("resolving");
    }
    else if (secure.error && fallbackPending) setMediaState("resolving");
    else if (secure.error) setMediaState("error");
    else if (sourceUrl && kind !== "unsupported") setMediaState(loadedUrlRef.current === sourceUrl ? "ready" : "loading-media");
    else if (sourceUrl) setMediaState("ready");
  }, [asset?.url, fallbackPending, kind, secure.error, secure.loading, sourceUrl, variant]);

  const showLoaded = () => {
    loadedUrlRef.current = sourceUrl;
    setMediaState("ready");
  };

  const retry = () => {
    loadedUrlRef.current = null;
    setMediaState("resolving");
    setOriginalOpenError(false);
    setRetryNonce((value) => value + 1);
    setFallbackPending(false);
    setFallbackToOriginal(false);
    if (preResolvedUrl) { setSkipPreResolved(true); return; }
    if (managed && !fallbackToOriginal) secure.refresh();
    else if (managed) return;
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
      title={shortenFileName(asset?.name) || "Vista previa"}
      wide
      stickyHeader
      hideStripe
      closeOnBackdrop
      closeOnEscape
      className={`designer-asset-review-drawer${centered ? " is-centered" : ""}`}
      overlayClassName={`designer-asset-review-drawer-overlay${centered ? " is-centered" : ""}`}
    >
      <div className="designer-asset-review-content" aria-live="polite" aria-busy={mediaState === "resolving" || mediaState === "loading-media"}>
        {centered && kind === "image" && !showError && (
          <div
            className="designer-asset-review-media-frame"
            style={{ width: centeredFrameSize.width, height: centeredFrameSize.height }}
          >
            {(mediaState === "resolving" || mediaState === "loading-media" || mediaState === "ready") && (
              <div
                className={`designer-asset-review-skeleton is-overlay${mediaState === "ready" ? " is-loaded" : ""}`}
                role="status"
                aria-label="Cargando vista previa"
                aria-hidden={mediaState === "ready"}
              >
                <span className="designer-asset-review-skeleton__image" aria-hidden="true" />
                <span className="pd-sr-only">Cargando vista previa…</span>
              </div>
            )}
            {sourceUrl && !secure.loading && !secure.error && (
              <img
                key={retryNonce}
                src={sourceUrl}
                alt={`Vista previa de ${asset?.name || "archivo"}`}
                className={mediaState === "ready" ? "is-ready" : "is-loading"}
                loading="eager"
                decoding="async"
                fetchPriority="high"
                onLoad={(event) => {
                  const { naturalWidth, naturalHeight } = event.currentTarget;
                  if (naturalWidth && naturalHeight) {
                    setCenteredFrameSize(getCenteredFrameSize(naturalWidth, naturalHeight));
                  }
                  showLoaded();
                }}
                onError={() => {
                  // The handed-over URL may have expired: fall back to resolving a fresh one through the hook.
                  if (preResolvedUrl) {
                    setSkipPreResolved(true);
                    setMediaState("resolving");
                    return;
                  }
                  if (managed && variant === "preview") {
                    setMediaState("resolving");
                    setFallbackPending(true);
                    setFallbackToOriginal(true);
                    return;
                  }
                  setMediaState("error");
                }}
              />
            )}
          </div>
        )}
        {!centered && (mediaState === "resolving" || mediaState === "loading-media") && (
          <div className="designer-asset-review-skeleton" role="status" aria-label="Cargando vista previa">
            <span className="designer-asset-review-skeleton__image" aria-hidden="true" />
            <span className="designer-asset-review-skeleton__line" aria-hidden="true" />
            <span className="pd-sr-only">Cargando vista previa…</span>
          </div>
        )}
        {showError && (
          <div className="designer-asset-review-error" role="alert">
            <p>No se pudo cargar este archivo.</p>
            <button type="button" onClick={retry}>Reintentar</button>
            {originalOpenError && <p className="designer-asset-review-open-error">No se pudo abrir el archivo original.</p>}
            {!centered && managed && (kind === "image" || kind === "pdf") && (
              <button type="button" className="designer-asset-review-original" onClick={openOriginal}>
                Abrir original
              </button>
            )}
          </div>
        )}
        {!centered && sourceUrl && !secure.loading && !secure.error && kind === "image" && (
          <>
            <img
              key={retryNonce}
              src={sourceUrl}
              alt={`Vista previa de ${asset?.name || "archivo"}`}
              className={mediaState === "ready" ? "is-ready" : "is-loading"}
              onLoad={showLoaded}
              onError={() => setMediaState("error")}
            />
            {!centered && (
              <button type="button" className="designer-asset-review-original" onClick={openOriginal}>
                Abrir original
              </button>
            )}
            {originalOpenError && <p className="designer-asset-review-open-error" role="alert">No se pudo abrir el archivo original.</p>}
          </>
        )}
        {sourceUrl && !secure.loading && !secure.error && kind === "pdf" && (
          <iframe
            key={retryNonce}
            src={sourceUrl}
            title={`Vista previa de ${asset?.name || "archivo"}`}
            onLoad={showLoaded}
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
