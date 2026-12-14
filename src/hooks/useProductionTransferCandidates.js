import { useEffect, useState } from "react";
import { supabase } from "../../supabaseClient";

// How many same-area teammates can receive files of this order. Drives the enabled state of "Traspasar archivo".
// The RPC raises when the caller has nothing left to transfer, which simply means "no candidates".
export default function useProductionTransferCandidates(orderId, enabled, refreshKey = "") {
  const [state, setState] = useState({ count: 0, loading: false });

  useEffect(() => {
    if (!orderId || !enabled) {
      setState({ count: 0, loading: false });
      return undefined;
    }

    let active = true;
    setState((current) => ({ ...current, loading: true }));
    Promise.resolve(supabase.rpc("get_production_file_transfer_candidates", { p_order_id: orderId }))
      .then((result) => {
        if (!active) return;
        const { data, error } = result || {};
        setState({ count: !error && Array.isArray(data) ? data.length : 0, loading: false });
      })
      .catch(() => {
        if (active) setState({ count: 0, loading: false });
      });

    return () => { active = false; };
  }, [orderId, enabled, refreshKey]);

  return state;
}
