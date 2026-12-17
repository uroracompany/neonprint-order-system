export const STAGE_TAKEOVER_MIN_REASON_LENGTH = 10;

const STAGE_FIELDS = { design: "designer_id", quote: "quote_id", delivery: "delivery_id" };

// Owner decision D5 (2026-12-17): a semi_admin may take a stage from its current responsible only with a reason.
// semi_admin_assign_stage_responsibility validates the same rule in SQL and notifies the displaced person.
export const needsStageTakeoverReason = (order, stage, assigneeId, actorId) => {
  const field = STAGE_FIELDS[stage];
  if (!field || !order) return false;
  const previousId = order[field] || null;
  return Boolean(previousId) && previousId !== assigneeId && previousId !== actorId;
};
