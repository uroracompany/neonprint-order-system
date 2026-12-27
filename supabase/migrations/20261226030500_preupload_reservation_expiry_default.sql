-- How long a file uploaded before its order waits for it. The server used to send this date from its own clock, so a computer
-- with the wrong time reserved files that were already expired. Apply it before the code that stops sending the date.
alter table public.order_asset_preupload_reservations
  alter column expires_at set default (now() + interval '30 minutes');
