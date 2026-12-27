import { useCallback, useMemo } from "react";
import useNewOrderAssignments from "./useNewOrderAssignments";
import useProductionTransferReceipts from "./useProductionTransferReceipts";

/**
 * The orders that have just reached this person, sent by Diseño, by who leads the area or by a teammate.
 * - news: Map of the id of an order to when it arrived.
 * - markSeen(orderId): it is not new any more; answers the name of the teammate who passed it, if it was one.
 */
export function useProductionNews(userId) {
  const { pendingByOrder: sent, acknowledgeOrder: seeSent } = useNewOrderAssignments(userId, "production");
  const { pendingByOrder: passed, acknowledgeOrder: seePassed } = useProductionTransferReceipts(userId);

  const news = useMemo(() => new Map([
    ...Object.entries(sent).map(([orderId, receipt]) => [orderId, receipt.assigned_at]),
    ...Object.entries(passed).map(([orderId, receipts]) => [orderId, receipts[0].assigned_at]),
  ]), [passed, sent]);

  const markSeen = useCallback((orderId) => {
    if (sent[orderId]) void seeSent(orderId);
    if (!passed[orderId]) return "";
    void seePassed(orderId);
    return passed[orderId][0].sender_name || "";
  }, [passed, seePassed, seeSent, sent]);

  return { news, markSeen };
}
