import { useCallback, useEffect, useState } from "react";
import { listFileThumbnails } from "../services/productionService";
import { cacheThumbnail, getCachedThumbnail } from "../utils/orderFileThumbnails";

const asked = new Set();
const AT_ONCE = 40;

/**
 * The saved first look of the files of a list, from any order. Each one is asked for once; `add(fileId, thumbnail)` keeps the one
 * that the browser drew. `ready`: whether the saved ones have arrived, so that none is drawn twice.
 */
export function useProductionThumbnails(fileIds) {
  const [, setVersion] = useState(0);
  const [ready, setReady] = useState(false);
  const key = fileIds.join(",");

  useEffect(() => {
    let live = true;
    const missing = key.split(",").filter((id) => id && !asked.has(id) && !getCachedThumbnail(id));
    missing.forEach((id) => asked.add(id));
    const groups = [];
    for (let start = 0; start < missing.length; start += AT_ONCE) groups.push(missing.slice(start, start + AT_ONCE));
    Promise.all(groups.map(async (ids) => {
      const { data } = await listFileThumbnails(ids);
      (data || []).forEach((row) => cacheThumbnail(row.order_file_id, { dataUrl: row.data_url, lqip: row.lqip || null, width: row.width, height: row.height }));
    })).catch((error) => console.warn("No se pudieron leer las vistas previas:", error?.message || error)).then(() => {
      if (!live) return;
      setReady(true);
      setVersion((value) => value + 1);
    });
    return () => { live = false; };
  }, [key]);

  const add = useCallback((fileId, thumbnail) => {
    cacheThumbnail(fileId, thumbnail);
    setVersion((value) => value + 1);
  }, []);
  return { ready, get: getCachedThumbnail, add };
}
