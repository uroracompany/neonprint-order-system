import { useEffect, useState } from "react";
import { supabase } from "../../supabaseClient";

// Read-only overview of EVERY file of the order (all areas and operators). The table is RLS-filtered to the caller's
// own files, so this goes through get_production_order_files_overview, which returns metadata only (no URL).
// `refreshKey` changes when realtime reports a change, which re-reads the overview.
export default function useProductionOrderFiles(orderId, refreshKey = "") {
  const [state, setState] = useState({ orderId: null, files: [], error: false });

  useEffect(() => {
    if (!orderId) return undefined;

    let active = true;
    Promise.resolve(supabase.rpc("get_production_order_files_overview", { p_order_id: orderId }))
      .then((result) => {
        if (!active) return;
        const { data, error } = result || {};
        setState(error || !Array.isArray(data)
          ? { orderId, files: [], error: Boolean(error) }
          : { orderId, files: data, error: false });
      })
      .catch(() => {
        if (active) setState({ orderId, files: [], error: true });
      });

    return () => { active = false; };
  }, [orderId, refreshKey]);

  // Never show another order's files while the new one is loading.
  return state.orderId === orderId ? state : { orderId, files: [], error: false };
}
