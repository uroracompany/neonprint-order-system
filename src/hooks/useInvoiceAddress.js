import { useLocation, useNavigate } from "react-router-dom";

/**
 * The address of the invoice that is open, ?invoice=, over whatever was open before: its order or the list. A reload keeps it
 * and the browser's back button closes it.
 */
export function useInvoiceAddress() {
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();
  const params = new URLSearchParams(search);
  const id = params.get("invoice");

  const go = (value, options) => {
    if (value) params.set("invoice", value);
    else params.delete("invoice");
    navigate({ pathname, search: String(params) }, options);
  };
  const leave = () => go(null, { replace: true, state: { ...state, isOverPage: false } });

  return {
    id,
    // From one invoice to another, the way back is still where the first one was opened.
    open: (value) => go(value, { replace: Boolean(id), state: { ...state, isOverPage: id ? Boolean(state?.isOverPage) : true } }),
    close: () => {
      if (state?.isOverPage) navigate(-1);
      else leave();
    },
    leave,
  };
}
