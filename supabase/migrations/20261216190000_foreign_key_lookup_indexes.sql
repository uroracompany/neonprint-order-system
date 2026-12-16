-- Day 5 (2026-12-15): index the foreign keys that are read on hot paths or checked when a parent row is deleted.
-- Source: Supabase performance advisor "unindexed_foreign_keys" (47 findings). Only the ones below are on paths the
-- operational modules use; the rest point at profiles/audit columns that are written once and never filtered on.
-- The tables are small, so a plain CREATE INDEX (short lock) is safe inside the migration transaction.

-- Browser push: subscriptions are looked up per user when a notification is dispatched.
create index if not exists idx_push_subscriptions_user_id
  on public.push_subscriptions (user_id);

-- Browser push: deleting a subscription cascades to its delivery jobs.
create index if not exists idx_push_delivery_jobs_subscription_id
  on private.push_delivery_jobs (subscription_id);

-- Production: the producer's read policy filters files by assigned_to = auth.uid().
create index if not exists idx_order_production_files_assigned_to
  on public.order_production_files (assigned_to);

-- Entrega: rework events are read by the assigned delivery user (RLS) and block deleting that profile.
create index if not exists idx_delivery_rework_events_delivery_id
  on public.delivery_rework_events (delivery_id);

-- Order deletion/purge checks these children by order_id.
create index if not exists idx_client_payment_allocations_order_id
  on public.client_payment_allocations (order_id);

create index if not exists idx_order_asset_cleanup_queue_order_id
  on public.order_asset_cleanup_queue (order_id);

create index if not exists idx_order_creation_commands_order_id
  on public.order_creation_commands (order_id);
