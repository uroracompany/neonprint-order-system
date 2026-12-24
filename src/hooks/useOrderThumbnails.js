import { useCallback, useEffect, useState } from "react";
import { cacheThumbnail, getCachedThumbnail, loadOrderThumbnails, saveOrderThumbnail } from "../utils/orderFileThumbnails";

// The saved first look of each file of an order. `addThumbnail` shows a new one at once and saves it for the next visit.
export function useOrderThumbnails(orderId, { canSave = false } = {}) {
  const [thumbnails, setThumbnails] = useState(() => new Map());

  useEffect(() => {
    let live = true;
    setThumbnails(new Map());
    loadOrderThumbnails(orderId).then((rows) => {
      if (live && rows.length) setThumbnails((current) => new Map([...rows.map((row) => [row.fileId, row.thumbnail]), ...current]));
    });
    return () => { live = false; };
  }, [orderId]);

  const getThumbnail = (fileId) => thumbnails.get(fileId) || getCachedThumbnail(fileId);

  const addThumbnail = useCallback((fileId, thumbnail) => {
    if (!fileId || !thumbnail) return;
    cacheThumbnail(fileId, thumbnail);
    setThumbnails((current) => new Map(current).set(fileId, thumbnail));
    if (canSave) void saveOrderThumbnail({ orderId, fileId, thumbnail });
  }, [canSave, orderId]);

  return { getThumbnail, addThumbnail };
}
