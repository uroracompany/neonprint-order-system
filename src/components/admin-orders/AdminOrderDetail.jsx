// Order detail of the admin: the shared detail (same tabs as Ventas) with the admin's own next-step guidance.
import SellerOrderDetail from "../orders/SellerOrderDetail";
import { getOrderReturnTitle } from "../../utils/orderStage";

function getAdminNextAction(order, { returned, returnedByCashier }) {
  if (order.operational_status === "blocked") {
    return { id: "blocked", tone: "danger", title: "Orden bloqueada", detail: order.blocked_reason_detail || "Reanúdala desde Gestión para que pueda avanzar." };
  }
  if (returned) {
    return { id: "returned", tone: "warning", title: getOrderReturnTitle(order, returnedByCashier), detail: "Revisa el motivo de la devolución en Información." };
  }
  return null;
}

export default function AdminOrderDetail(props) {
  return <SellerOrderDetail {...props} getNextAction={getAdminNextAction} />;
}
