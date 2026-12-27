import { setOrderPriority } from "../services/orderRequestsService";
import { isUrgentOrder } from "../utils/constants";
import { getOrderActionError } from "../utils/orderStale";

/** Marks an order 911 or takes it back, with a way to undo it. onSaved(order); onMessage as showToast of useToast. */
export function useOrderPriority({ onSaved, onMessage }) {
  const change = async (order, urgent, isUndo) => {
    const { data, error } = await setOrderPriority(order.id, urgent);
    if (error) {
      onMessage(getOrderActionError(error, "No se pudo cambiar la prioridad.", "order-priority"), "error");
      return;
    }
    onSaved(data);
    onMessage(
      urgent ? `La orden de ${order.client_name} ahora es 911` : `La orden de ${order.client_name} ya no es 911`,
      "success",
      isUndo ? null : { label: "Deshacer", onClick: () => void change(order, !urgent, true) },
    );
  };
  return (order) => change(order, !isUrgentOrder(order), false);
}
