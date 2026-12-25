import { useLocation, useNavigate } from "react-router-dom";

/**
 * The address of the credits in Caja: ?view=credits, and &client= with one client open. So a reload stays where it was and the
 * browser's back button closes the client. The rest of the address is kept.
 */
export function useCreditsAddress() {
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();
  const params = new URLSearchParams(search);
  const isOpen = params.get("view") === "credits";
  const clientId = (isOpen && params.get("client")) || null;

  const go = (view, client, options) => {
    const next = new URLSearchParams(search);
    ["view", "client", "order", "orderId"].forEach((name) => next.delete(name));
    if (view) next.set("view", view);
    if (client) next.set("client", client);
    navigate({ pathname, search: String(next) }, options);
  };

  return {
    isOpen,
    clientId,
    openOrders: () => go(null, null, { replace: true }),
    openList: () => go("credits", null, { replace: true }),
    openClient: (id) => go("credits", id, { state: { fromCredits: true } }),
    closeClient: () => {
      if (state?.fromCredits) navigate(-1);
      else go("credits", null, { replace: true });
    },
  };
}
