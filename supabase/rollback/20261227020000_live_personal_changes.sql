-- Reverse of supabase/migrations/20261227020000_live_personal_changes.sql.
-- Publish first the code from before it: the new screens have no other notice of these changes.
begin;
drop trigger trg_broadcast_personal_change on public.notifications;
drop trigger trg_broadcast_personal_change on public.order_event_reviews;
drop trigger trg_broadcast_personal_change on public.order_assignment_receipts;
drop trigger trg_broadcast_personal_change on public.order_return_handoffs;
drop trigger trg_broadcast_personal_change on public.profiles;
drop function public.broadcast_personal_change();
commit;
