import { useLocation, useNavigate } from "react-router-dom";

/**
 * The part of Control de caja in sight: its first list without anything in the address, or ?view=credits, with &client= for one client open,
 * and ?view=orders for the orders without an invoice. So a reload stays where it was and the browser's back button closes the
 * client. The rest of the address is kept.
 */
export function useCreditsAddress() {
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();
  const params = new URLSearchParams(search);
  const view = params.get("view");
  const isOpen = view === "credits";
  const clientId = (isOpen && params.get("client")) || null;

  const go = (nextView, client, options) => {
    const next = new URLSearchParams(search);
    ["view", "client", "order", "orderId", "invoice"].forEach((name) => next.delete(name));
    if (nextView) next.set("view", nextView);
    if (client) next.set("client", client);
    navigate({ pathname, search: String(next) }, options);
  };

  return {
    isOpen,
    isOrders: view === "orders",
    clientId,
    openFirst: () => go(null, null, { replace: true }),
    openOrders: () => go("orders", null, { replace: true }),
    openList: () => go("credits", null, { replace: true }),
    openClient: (id) => go("credits", id, { state: { fromCredits: true } }),
    closeClient: () => {
      if (state?.fromCredits) navigate(-1);
      else go("credits", null, { replace: true });
    },
  };
}
