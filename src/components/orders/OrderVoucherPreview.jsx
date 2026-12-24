import { useCallback, useEffect, useState } from "react";
import DesignerAssetReviewDrawer from "../designer/DesignerAssetReviewDrawer";
import { useSecureFileUrl } from "../../hooks/useSecureFileUrl";
import { requiresOrderAssetGateway } from "../../utils/fileAccess";
import { Icons } from "../../utils/icons";
import "./OrderVoucherPreview.css";

// Voucher card: the whole image in a normal-size frame; click it (or "Ver completo") to open the same centered
// viewer the Designer uses. It loads the light 1600px "preview" variant through the shared signed-URL cache and
// only falls back to the original file if that fails. The viewer reuses the URL already loaded here.
function OrderVoucherContent({ previewReference, variant, onUseOriginal, title, extraAction }) {
  const usesGateway = requiresOrderAssetGateway(previewReference);
  const [imageStatus, setImageStatus] = useState("loading");
  const [dimensions, setDimensions] = useState(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const secure = useSecureFileUrl(usesGateway ? previewReference : null, { download: false, variant });
  const resolveFailed = usesGateway && Boolean(secure.error);

  useEffect(() => {
    if (resolveFailed && variant === "preview") onUseOriginal();
  }, [onUseOriginal, resolveFailed, variant]);

  const previewUrl = usesGateway ? secure.resolvedUrl : previewReference;
  const failed = imageStatus === "error" || (resolveFailed && variant === "original");
  const ready = imageStatus === "ready";

  if (failed) {
    return (
      <>
        <span className="ovp-empty" role="alert">No se pudo cargar el voucher de la orden.</span>
        {extraAction && <div className="ovp-actions">{extraAction}</div>}
      </>
    );
  }

  return (
    <>
      {/* The skeleton is absolutely positioned: the frame must be its own positioning context. */}
      <div className={`ovp-frame${ready ? " is-ready" : ""}`}>
        {previewUrl && (
          <img
            src={previewUrl}
            alt={title}
            className={`ovp-image${ready ? "" : " is-loading"}`}
            loading="eager"
            decoding="async"
            fetchPriority="high"
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              if (naturalWidth && naturalHeight) setDimensions({ width: naturalWidth, height: naturalHeight });
              setImageStatus("ready");
            }}
            onError={() => {
              if (usesGateway && variant === "preview") {
                onUseOriginal();
                return;
              }
              setImageStatus("error");
            }}
          />
        )}
        {ready
          ? <button type="button" className="ovp-open" aria-label="Ver voucher en grande" onClick={() => setViewerOpen(true)} />
          : <div className="ovp-skeleton" role="status" aria-label="Cargando voucher de la orden..."><span /></div>}
      </div>
      {(ready || extraAction) && (
        <div className="ovp-actions">
          {extraAction}
          {ready && (
            <button type="button" className="ovp-open-full" onClick={() => setViewerOpen(true)}>
              <Icons.Eye /> Ver completo
            </button>
          )}
        </div>
      )}
      {viewerOpen && previewUrl && (
        <DesignerAssetReviewDrawer
          key={previewReference}
          asset={{ url: previewReference, name: title, type: "image", variant, centered: true, resolvedUrl: previewUrl, ...dimensions }}
          centered
          onClose={() => setViewerOpen(false)}
        />
      )}
    </>
  );
}

// `extraAction`: another button beside "Ver completo".
export default function OrderVoucherPreview({ order, title = "Voucher de la orden", className = "", headingLevel = "h4", extraAction = null }) {
  const Heading = headingLevel;
  const previewReference = String(order?.preview_image || "").trim();
  // Remember which file fell back to the original, so a different order starts again with the light variant.
  const [fallback, setFallback] = useState({ reference: "", original: false });
  const variant = fallback.original && fallback.reference === previewReference ? "original" : "preview";
  const useOriginal = useCallback(() => setFallback({ reference: previewReference, original: true }), [previewReference]);

  return (
    <section className={`ovp-card${className ? ` ${className}` : ""}`} aria-label={title}>
      <Heading className="ovp-title"><Icons.Eye /> {title}</Heading>
      {previewReference
        ? <OrderVoucherContent key={`${previewReference}:${variant}`} previewReference={previewReference} variant={variant} onUseOriginal={useOriginal} title={title} extraAction={extraAction} />
        : <span className="ovp-empty">No hay voucher de la orden cargado.</span>}
    </section>
  );
}
