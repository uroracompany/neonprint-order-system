import { useCallback, useMemo } from "react";
import { listOpenWork, listReturnedWork } from "../services/productionService";
import { STEP, compareWork, getFileStep, getPrinterQueues, getProductionWork, toWorkArea } from "../utils/productionWork";
import { useFileSteps } from "./useFileSteps";
import { useLatestRead } from "./useLatestRead";
import { useProductionThumbnails } from "./useProductionThumbnails";
import { useShopAreas } from "./useShopAreas";

/**
 * The files of Producción, in all its areas, for whoever does not work in one: Administración, or a Semi-Administrador with what they
 * designed and make.
 * - orders: the ones in Producción. names: { [id]: name }. ownerId: only the files of this person, who chooses their printer too.
 * - news: Map of the id of an order to when it arrived. refreshOrders(): reads the orders again. onMessage: showToast.
 * Answers { work, areaOf(item), getQueues(item), thumbnails, returns, steps, loaded, failed, refresh }; `steps`: useFileSteps.
 */
export function useShopWork({ orders, names, ownerId = null, news, refreshOrders, onMessage }) {
  const shop = useShopAreas();
  const ids = orders.map((order) => order.id).join(",");
  const readReturned = useCallback(() => listReturnedWork(ids ? ids.split(",") : []), [ids]);
  const returned = useLatestRead(readReturned, { name: "lo que Entrega devolvió" });
  const returns = useMemo(() => returned.data && Object.fromEntries(returned.data.map((item) => [item.order_id, item])), [returned.data]);

  const areas = useMemo(() => shop.areas.map((area) => toWorkArea(area, shop.printers)), [shop.areas, shop.printers]);
  const work = useMemo(() => areas.flatMap((area) => getProductionWork(orders, {
    // What waits for a printer waits for its owner, not for who leads the area.
    area: ownerId && area.isRoom ? { ...area, leaderId: ownerId } : area,
    people: names,
    returns: returns || undefined,
    newOrders: news,
  })).filter((item) => !ownerId || item.file.assigned_to === ownerId).sort(compareWork), [areas, names, news, orders, ownerId, returns]);
  const thumbnails = useProductionThumbnails(useMemo(() => work.map((item) => item.file.order_file_id).filter(Boolean), [work]));

  // Only to choose a printer: what each one already has, of any order.
  const queue = useLatestRead(listOpenWork, { enabled: work.some((item) => item.step === STEP.SHARE), name: "el trabajo de las impresoras" });
  const areaOf = (item) => areas.find((area) => area.code === item.file.production_area_code);
  const getQueues = (item) => getPrinterQueues((queue.data || []).map((file) => ({ file, step: getFileStep(file) })), areaOf(item).printers);

  const steps = useFileSteps({ work, returns, refresh: () => Promise.all([refreshOrders(), returned.refresh()]), onMessage });
  return { work, areaOf, getQueues, thumbnails, returns, steps, loaded: shop.loaded, failed: shop.failed && !shop.loaded, refresh: shop.refresh };
}
