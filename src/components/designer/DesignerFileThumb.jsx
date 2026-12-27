// First look of a design file. It paints the saved WebP at once; a file that does not have one yet is drawn once in the
// browser, when it scrolls into view, and `onGenerated` saves it for the next visit.
import { useEffect, useRef, useState } from "react";
import { useRetry } from "../../hooks/useRetry";
import { resolveOrderAssetUrl } from "../../utils/fileAccess";
import { createThumbnailFromUrl, getThumbnailKind, isTooLargeForRemoteThumbnail } from "../../utils/fileThumbnail";
import { getFileExtension } from "../../utils/fileValidation";
import { enqueueThumbnailJob } from "../../utils/orderFileThumbnails";
import "../orders/OrderFileThumbnail.css";

export default function DesignerFileThumb({ file, thumbnail, onGenerated }) {
  const ref = useRef(null);
  const [inView, setInView] = useState(typeof IntersectionObserver === "undefined");
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const fileId = file.orderFile?.id;
  // A large file keeps the thumbnail saved when it was uploaded; without one it shows its extension.
  const unsupported = getThumbnailKind(file.name) === "unsupported"
    || isTooLargeForRemoteThumbnail({ url: file.url, sizeBytes: file.orderFile?.size_bytes });

  useEffect(() => {
    if (inView || !ref.current) return undefined;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setInView(true); }, { rootMargin: "120px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [inView]);

  useEffect(() => {
    if (thumbnail || !inView || !fileId || unsupported || failed) return undefined;
    let live = true;
    enqueueThumbnailJob(async () => createThumbnailFromUrl(await resolveOrderAssetUrl(file.url, { expiresIn: 120 }), file.name))
      .then((generated) => {
        if (!live) return;
        if (generated) onGenerated(file, generated);
        else setFailed(true);
      });
    return () => { live = false; };
  }, [thumbnail, inView, fileId, unsupported, failed, file, onGenerated]);

  useRetry(failed && !thumbnail, () => setFailed(false));

  return (
    <div ref={ref} className="designer-file-thumbnail">
      {thumbnail?.lqip && !loaded && <span className="designer-file-lqip" style={{ backgroundImage: `url(${thumbnail.lqip})` }} aria-hidden="true" />}
      {thumbnail && (
        <img
          ref={(element) => { if (element?.complete && element.naturalWidth) setLoaded(true); }}
          className={`designer-file-thumb-img${loaded ? " is-loaded" : ""}`}
          src={thumbnail.dataUrl}
          alt=""
          decoding="async"
          onLoad={() => setLoaded(true)}
        />
      )}
      {!thumbnail && !unsupported && !failed && <span className="designer-file-skeleton" />}
      {!thumbnail && (unsupported || failed) && <span className="designer-file-type">{getFileExtension(file.name).toUpperCase() || "?"}</span>}
    </div>
  );
}
