-- Go back first to the code that sends the date: without the default, a reservation that does not bring it is refused.
alter table public.order_asset_preupload_reservations alter column expires_at drop default;
