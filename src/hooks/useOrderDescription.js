import { useEffect, useRef, useState } from "react";
import { useKeptState } from "./useKeptState";

/**
 * The description of an order while it is being written: saved when the person asks for it, and also if they leave without
 * asking, so that nothing is lost. What could not be saved waits here (useKeptState).
 * `onSave(text)` answers { problem, order }: "" or why it could not be saved, and the order as it is now.
 */
export function useOrderDescription({ order, editable, onSave }) {
  const [draft, setDraft] = useKeptState(`${order.id}/description`, null);
  // Also if the person leaves and comes back while it is being saved.
  const [saving, setSaving] = useKeptState(`${order.id}/description-saving`, false);
  const [hasSaved, setHasSaved] = useState(false);
  const [error, setError] = useState("");
  const saved = String(order.description || "").trim();
  const text = draft ?? saved;
  const hasChanges = draft !== null && draft.trim() !== saved;
  const canSave = editable && hasChanges && Boolean(text.trim()) && !saving;

  const write = (value) => {
    setError("");
    setHasSaved(false);
    setDraft(value);
  };
  // Answers with the order as it is now, or null if it could not be saved.
  const save = async () => {
    setSaving(true);
    setError("");
    const { problem, order: current } = await onSave(text.trim());
    // What was written meanwhile stays.
    if (!problem) setDraft((value) => (value === text ? null : value));
    setSaving(false);
    setHasSaved(!problem);
    setError(problem);
    return problem ? null : current;
  };

  const latestRef = useRef({});
  useEffect(() => { latestRef.current = { canSave, save }; });
  useEffect(() => () => {
    if (latestRef.current.canSave) void latestRef.current.save();
  }, []);

  return { text, write, save, saving, hasChanges, canSave, justSaved: hasSaved && !hasChanges, error };
}
