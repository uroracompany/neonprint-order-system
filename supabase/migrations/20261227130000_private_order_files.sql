-- The files and the vouchers of the orders open only with the temporary link that api/files.js gives to a person who can see
-- the order. Before, whoever knew their address could open them without signing in.
update storage.buckets set public = false where id in ('order-docs', 'order-previews') and public;

-- Only other functions of the database use it.
revoke execute on function public.refresh_order_file_specification_summary(uuid) from authenticated;
