import { useEffect, useState } from "react";
import { renderPdfFirstPage } from "../utils/pdfRender";

const THUMBNAIL_WIDTH = 240; // rendered at ~3x the 76px slot so it stays sharp on HiDPI screens
const cache = new Map();

/**
 * Renders page 1 of a PDF to an image. `cacheKey` must be stable across the
 * short-lived signed URLs so reopening the tab does not re-download the file.
 */
export function usePdfThumbnail(sourceUrl, cacheKey) {
  const [state, setState] = useState({ key: null, image: null, failed: false });

  useEffect(() => {
    if (!sourceUrl || !cacheKey) return undefined;
    if (cache.has(cacheKey)) return undefined;
    let live = true;
    renderPdfFirstPage(sourceUrl, THUMBNAIL_WIDTH)
      .then((canvas) => canvas.toDataURL("image/webp", 0.85))
      .then((image) => { cache.set(cacheKey, image); if (live) setState({ key: cacheKey, image, failed: false }); })
      .catch(() => { if (live) setState({ key: cacheKey, image: null, failed: true }); });
    return () => { live = false; };
  }, [sourceUrl, cacheKey]);

  if (!sourceUrl || !cacheKey) return { image: null, loading: false, failed: false };
  if (cache.has(cacheKey)) return { image: cache.get(cacheKey), loading: false, failed: false };
  if (state.key === cacheKey) return { image: state.image, loading: false, failed: state.failed };
  return { image: null, loading: true, failed: false };
}
