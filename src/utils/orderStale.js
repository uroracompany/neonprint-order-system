import { toUserMessage } from "./userFacingError";

// The second one is how the API of Ventas says it.
export const isOrderStale = (error) => [error?.message, error?.code].some((text) => /ORDER_STALE|cambi[oó] mientras la editabas/.test(String(text)));

// What to say when an action on an order fails, also when someone else changed it first.
export const getOrderActionError = (error, fallback, context) => (
  isOrderStale(error)
    ? "Alguien cambió esta orden antes que tú. Ya tienes la versión nueva: revísala e inténtalo otra vez."
    : toUserMessage(error, fallback, { context }).message
);
