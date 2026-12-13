-- Baseline patch 003: reference/config data (no customer data).
-- schema.sql is structure-only, so a fresh staging project had empty catalogs:
-- the "Area de produccion" selector had no options and order aging policies were absent.
-- Idempotent: safe to run more than once.

insert into public.production_areas (code, label, is_active, producer_role) values
  ('digital', 'Digital', true, 'digital_producer'),
  ('dtf',     'DTF',     true, 'dtf_producer'),
  ('ploteo',  'Ploteo',  true, 'ploteo_producer')
on conflict do nothing;

insert into public.order_workflow_policies (status, order_type, warning_after_hours, critical_after_hours)
select s.status, t.order_type, t.warn, t.crit
from (values ('Pending'), ('in_Design'), ('in_Quote'), ('in_Production'), ('in_Termination'), ('in_Completed')) as s(status)
cross join (values ('orden normal', 48, 96), ('orden 911', 4, 12)) as t(order_type, warn, crit)
on conflict do nothing;
