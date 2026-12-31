import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../supabaseClient";
import useOwnRowsRealtime from "./useOwnRowsRealtime";

export const groupNewOrderAssignments = (assignments = []) => assignments.reduce((byOrder, assignment) => {
  if (!assignment?.order_id) return byOrder;
  const current = byOrder[assignment.order_id];
  if (!current || new Date(assignment.assigned_at) > new Date(current.assigned_at)) {
    byOrder[assignment.order_id] = assignment;
  }
  return byOrder;
}, {});

/** `assignmentModule`: "design", "billing", "quote", "production" or "delivery"; ANY_MODULE for whoever works in all of them. */
export const ANY_MODULE = "any";
export default function useNewOrderAssignments(userId, assignmentModule) {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [acknowledgingOrderId, setAcknowledgingOrderId] = useState(null);
  const refreshVersionRef = useRef(0);
  const acknowledgingOrderRef = useRef(null);

  const refresh = useCallback(async () => {
    const version = ++refreshVersionRef.current;
    if (!userId || !assignmentModule) {
      setAssignments([]);
      setLoading(false);
      return;
    }

    const receipts = supabase
      .from("order_assignment_receipts")
      .select("id, order_id, assignment_module, assignment_source, source_assignment_id, assigned_at")
      .eq("user_id", userId);
    const { data, error } = await (assignmentModule === ANY_MODULE ? receipts : receipts.eq("assignment_module", assignmentModule))
      .neq("assignment_source", "production_file_transfer")
      .is("seen_at", null)
      .order("assigned_at", { ascending: false });

    if (version !== refreshVersionRef.current) return;
    setAssignments(error || !Array.isArray(data) ? [] : data);
    setLoading(false);
  }, [assignmentModule, userId]);

  useEffect(() => {
    refreshVersionRef.current += 1;
    setAssignments([]);
    setAcknowledgingOrderId(null);
    acknowledgingOrderRef.current = null;
    setLoading(true);
    void refresh();
    return () => { refreshVersionRef.current += 1; };
  }, [refresh]);

  useOwnRowsRealtime({ userId, table: "order_assignment_receipts", refresh });

  const acknowledgeOrder = useCallback(async (orderId) => {
    if (!orderId || !assignmentModule || acknowledgingOrderRef.current === orderId) return false;
    acknowledgingOrderRef.current = orderId;
    setAcknowledgingOrderId(orderId);

    const modules = assignmentModule === ANY_MODULE
      ? [...new Set(assignments.filter((assignment) => assignment.order_id === orderId).map((assignment) => assignment.assignment_module))]
      : [assignmentModule];
    const answers = await Promise.all(modules.map((module) => supabase.rpc("mark_order_assignment_receipts_seen", {
      p_order_id: orderId,
      p_assignment_module: module,
    })));

    if (answers.some(({ error }) => error)) {
      acknowledgingOrderRef.current = null;
      setAcknowledgingOrderId(null);
      return false;
    }

    setAssignments((current) => current.filter((assignment) => assignment.order_id !== orderId));
    acknowledgingOrderRef.current = null;
    setAcknowledgingOrderId(null);
    return true;
  }, [assignmentModule, assignments]);

  const pendingByOrder = useMemo(() => groupNewOrderAssignments(assignments), [assignments]);

  return {
    pendingByOrder,
    pendingCount: assignments.length,
    loading,
    acknowledgingOrderId,
    acknowledgeOrder,
    refresh,
  };
}
