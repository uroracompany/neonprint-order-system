import { supabase } from "../../supabaseClient";

const cache = new Map(); // order_file_id -> { dataUrl, lqip, width, height }

export const getCachedThumbnail = (fileId) => (fileId ? cache.get(fileId) || null : null);
export const cacheThumbnail = (fileId, thumbnail) => { if (fileId && thumbnail?.dataUrl) cache.set(fileId, thumbnail); };

/** One query for every thumbnail of an order. Read access follows order_files RLS. */
export async function loadOrderThumbnails(orderId) {
  if (!orderId) return [];
  try {
    const { data, error } = await supabase
      .from("order_file_thumbnails")
      .select("order_file_id,data_url,lqip,width,height")
      .eq("order_id", orderId);
    if (error || !Array.isArray(data)) return [];
    return data.map((row) => {
      const thumbnail = { dataUrl: row.data_url, lqip: row.lqip || null, width: row.width, height: row.height };
      cacheThumbnail(row.order_file_id, thumbnail);
      return { fileId: row.order_file_id, thumbnail };
    });
  } catch {
    return []; // thumbnails are an enhancement: fall back to on-demand generation
  }
}

/** Persists a thumbnail; never throws (a missing thumbnail must not block an upload). */
export async function saveOrderThumbnail({ orderId, fileId, thumbnail }) {
  if (!orderId || !fileId || !thumbnail?.dataUrl) return false;
  cacheThumbnail(fileId, thumbnail);
  try {
    const { error } = await supabase.rpc("set_order_file_thumbnail", {
      p_order_id: orderId,
      p_order_file_id: fileId,
      p_data_url: thumbnail.dataUrl,
      p_lqip: thumbnail.lqip || null,
      p_width: thumbnail.width,
      p_height: thumbnail.height,
    });
    return !error;
  } catch {
    return false;
  }
}

// Backfill/generation work is limited so a long file list never floods the network or CPU.
const MAX_CONCURRENT_JOBS = 2;
const queue = [];
let running = 0;
const pump = () => {
  while (running < MAX_CONCURRENT_JOBS && queue.length) {
    const job = queue.shift();
    running += 1;
    job().finally(() => { running -= 1; pump(); });
  }
};
export const enqueueThumbnailJob = (job) => new Promise((resolve) => {
  queue.push(() => Promise.resolve().then(job).then(resolve, () => resolve(null)));
  pump();
});
