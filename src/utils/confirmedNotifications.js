// What this person just did here and the page already confirmed: a second message would only repeat it.
const CONFIRMED_ON_PAGE = new Set([
  "order_created",
  "designer_assigned_confirmation",
  "quote_assignment_confirmation",
  "semi_admin_order_created",
  "semi_admin_send_to_designer",
  "semi_admin_send_to_quote",
  "order_cancelled_confirmation",
  "production_routed_confirmation",
]);

export const isConfirmedOnPage = ({ metadata }, userId) => (
  (metadata?.delivery === "toast" || metadata?.actor_id === userId)
  && (CONFIRMED_ON_PAGE.has(metadata?.event_kind) || CONFIRMED_ON_PAGE.has(metadata?.event_type))
);
