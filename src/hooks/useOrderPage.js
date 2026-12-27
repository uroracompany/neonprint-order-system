import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

// The address keeps the rest of its parameters. `order` is the older name of `orderId`.
function getSearch(search, orderId = null) {
  const params = new URLSearchParams(search);
  params.delete("order");
  params.delete("orderId");
  params.delete("invoice");
  if (orderId) params.set("orderId", orderId);
  return String(params);
}

/**
 * The address of an order's page: ?orderId=, so that it survives a reload, the browser's back button closes it, and a
 * notification opens it with a link.
 * `open(orderId, part)` goes to one, maybe to one of its parts; `close()` goes back to the list; `leave()` forgets an address
 * that leads nowhere.
 */
export function useOrderAddress() {
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();
  const params = new URLSearchParams(search);
  const id = params.get("orderId") || params.get("order");

  // From one order to another, the way back is still the list.
  const open = (orderId, part = null) => navigate(
    { pathname, search: getSearch(search, orderId) },
    { replace: Boolean(id), state: { part, fromList: id ? Boolean(state?.fromList) : true } },
  );
  const leave = () => navigate({ pathname, search: getSearch(search) }, { replace: true });
  const close = () => {
    if (state?.fromList) navigate(-1);
    else leave();
  };

  return { id, part: state?.part || null, open, close, leave };
}

/**
 * The order that has its own page, for a section that has every order in its list.
 * - orders, ready: the list, and whether it has loaded.
 * - onOpen(order): it has just been opened. onMissing(): the address names an order that is not in the list.
 * `open(order, part)` opens one; the rest is as in useOrderAddress.
 */
export function useOrderPage({ orders, ready, onOpen, onMissing }) {
  const { id, part, open: openAddress, close, leave } = useOrderAddress();

  // Always the newest version. If a refresh leaves the order out, or it was just created, the one at hand is shown.
  const [atHand, setAtHand] = useState(null);
  const found = (id && orders.find((order) => order.id === id)) || null;
  if (found && found !== atHand) setAtHand(found);
  const order = found || (id && atHand?.id === id ? atHand : null);
  const openId = order?.id || null;
  const isMissing = Boolean(id) && ready && !order;

  const latestRef = useRef({});
  useEffect(() => {
    latestRef.current = { order, onOpen, onMissing, leave };
  });
  useEffect(() => {
    if (openId) latestRef.current.onOpen(latestRef.current.order);
  }, [openId]);
  useEffect(() => {
    if (!isMissing) return;
    latestRef.current.onMissing();
    latestRef.current.leave();
  }, [isMissing]);
  // An order that was closed is not at hand any more: coming back to its address reads the list again.
  useEffect(() => (id ? () => setAtHand((current) => (current?.id === id ? null : current)) : undefined), [id]);

  const open = (next, nextPart) => {
    setAtHand(next);
    openAddress(next.id, nextPart);
  };

  return { id, order, part, open, close };
}
