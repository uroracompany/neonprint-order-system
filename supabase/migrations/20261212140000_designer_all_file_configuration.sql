-- Backfill visible legacy design assets into the operational file catalogue.
-- Decode percent-escaped paths using the same approach as the existing
-- historical-asset catalogue migration. This is used only to match storage.
create or replace function public.designer_decode_storage_path(value text)
returns text language plpgsql immutable set search_path = pg_catalog as $$
declare remaining text := value; encoded_match text[]; match_position integer; decoded text := '';
begin
  while remaining <> '' loop
    encoded_match := regexp_match(remaining, '%(?:[0-9A-Fa-f]{2}%?)+');
    if encoded_match is null then return decoded || remaining; end if;
    match_position := position(encoded_match[1] in remaining);
    decoded := decoded || left(remaining, match_position - 1)
      || convert_from(decode(replace(encoded_match[1], '%', ''), 'hex'), 'UTF8');
    remaining := substring(remaining from match_position + length(encoded_match[1]));
  end loop;
  return decoded;
end; $$;
revoke all on function public.designer_decode_storage_path(text) from public, anon, authenticated;

-- Catalog legacy URLs only when an actual Supabase Storage object exists at
-- the exact order-scoped key. External URLs and uncatalogued R2 refs do not
-- create metadata rows.
with legacy_urls as (
  select o.id as order_id, o.created_by as uploaded_by, split_part(trim(both '"' from item.url), '?', 1) as asset_url
  from public.orders o
  cross join lateral public._production_file_urls_from_legacy(o.order_file_url::text) item(url)
), parsed_urls as (
  select order_id, uploaded_by,
    coalesce(
      regexp_match(asset_url, '^supabase://order-docs/(.*)$'),
      regexp_match(asset_url, '^https?://[^/]+/storage/v1/object/(?:public/|sign/|authenticated/)?order-docs/(.*)$')
    ) as matched_path
  from legacy_urls
), scoped_objects as (
  select parsed.order_id, parsed.uploaded_by,
    public.designer_decode_storage_path(parsed.matched_path[1]) as object_key
  from parsed_urls parsed
  where parsed.matched_path is not null and parsed.matched_path[1] <> ''
    and parsed.matched_path[1] !~ '(^|/)\.\.(/|$)'
), verified_objects as (
  select distinct scoped.order_id, scoped.uploaded_by, scoped.object_key, stored.metadata
  from scoped_objects scoped
  join storage.objects stored on stored.bucket_id = 'order-docs' and stored.name = scoped.object_key
  where scoped.object_key like ('orders/' || scoped.order_id::text || '/%')
)
insert into public.order_files(order_id, provider, bucket, object_key, original_filename, content_type, category, status, uploaded_by)
select verified.order_id, 'supabase', 'order-docs', verified.object_key,
  nullif(regexp_replace(verified.object_key, '^.*/', ''), ''),
  verified.metadata->>'mimetype', 'design', 'uploaded', verified.uploaded_by
from verified_objects verified
on conflict (provider, bucket, object_key) do nothing;

-- First bind pre-catalogue production rows only when the stored URL resolves to
-- an uploaded order_files object for this same order and the expected bucket.
update public.order_production_files pf
set order_file_id = f.id,
    url = case when f.provider = 'r2' then 'r2://' || f.bucket || '/' || f.object_key
      else 'supabase://' || f.bucket || '/' || f.object_key end,
    filename = coalesce(nullif(trim(pf.filename), ''), f.original_filename),
    updated_at = now()
from public.order_files f
where f.order_id = pf.order_id
  and f.category in ('design','production') and f.status = 'uploaded' and f.deleted_at is null
  and f.bucket = 'order-docs' and f.object_key like ('orders/' || f.order_id::text || '/%')
  and (pf.order_file_id is null or pf.order_file_id = f.id)
  and not exists (select 1 from public.order_production_files existing
    where existing.order_id = pf.order_id and existing.id <> pf.id
      and (existing.order_file_id = f.id or existing.url = case when f.provider = 'r2'
        then 'r2://' || f.bucket || '/' || f.object_key else 'supabase://' || f.bucket || '/' || f.object_key end))
  and (pf.url = ('r2://' || f.bucket || '/' || f.object_key)
    or pf.url = ('supabase://' || f.bucket || '/' || f.object_key)
    or (f.provider = 'supabase' and pf.url ~ '^https?://[^/]+/storage/v1/object/(public|sign|authenticated)/order-docs/'
      and f.object_key = regexp_replace(pf.url,
        '^https?://[^/]+/storage/v1/object/(?:public|sign|authenticated)/order-docs/([^?]+).*$','\1')));

insert into public.order_production_files(order_id, order_file_id, url, filename, public_label, production_area_code, status, created_by, updated_by)
select f.order_id, f.id,
  case when f.provider = 'r2' then 'r2://' || f.bucket || '/' || f.object_key else 'supabase://' || f.bucket || '/' || f.object_key end,
  f.original_filename, null, null, 'pending', f.uploaded_by, f.uploaded_by
from public.order_files f
where f.category in ('design','production') and f.status = 'uploaded' and f.deleted_at is null
  and f.order_id is not null and f.bucket = 'order-docs'
  and f.object_key like ('orders/' || f.order_id::text || '/%')
  and not exists (select 1 from public.order_production_files pf where pf.order_file_id = f.id)
on conflict (order_id, url) do nothing;

create or replace function public.designer_configure_order_file(
  p_order_id uuid, p_file_id uuid, p_expected_url text,
  p_public_label text, p_area_code text, p_assigned_to uuid
) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid(); v_order public.orders%rowtype; v_file public.order_production_files%rowtype;
  v_role text; v_owner uuid; v_updated public.orders%rowtype;
begin
  if v_actor is null or not exists (select 1 from public.profiles p where p.id=v_actor and p.role='designer' and coalesce(p.employment_status,true) and p.deleted_at is null) then
    raise exception 'Solo Diseño activo puede configurar archivos.';
  end if;
  select * into v_order from public.orders where id=p_order_id for update;
  if not found or v_order.designer_id is distinct from v_actor
    or coalesce(v_order.is_archived,false) or coalesce(v_order.is_archived_admin,false)
    or coalesce(v_order.is_archived_designer,false) or v_order.operational_status='blocked' then
    raise exception 'La orden no está disponible para Diseño.';
  end if;
  select * into v_file from public.order_production_files where id=p_file_id and order_id=p_order_id for update;
  if not found or v_file.url is distinct from p_expected_url or not exists (
    select 1 from public.order_files f where f.order_id=p_order_id and f.category in ('design','production') and f.status='uploaded' and f.deleted_at is null
    and f.bucket='order-docs' and f.object_key like ('orders/'||p_order_id::text||'/%')
    and (f.id=v_file.order_file_id or ('r2://'||f.bucket||'/'||f.object_key)=v_file.url or ('supabase://'||f.bucket||'/'||f.object_key)=v_file.url)
  ) then raise exception 'El archivo no tiene un registro seguro de almacenamiento.'; end if;

  if nullif(trim(coalesce(p_area_code,'')),'') is not null then
    select pa.producer_role into v_role from public.production_areas pa where pa.code=p_area_code and pa.is_active for share;
    if not found or v_role is null then raise exception 'Selecciona un área activa.'; end if;
    select opa.assigned_to into v_owner from public.order_production_assignments opa where opa.order_id=p_order_id and opa.production_area_code=p_area_code for update;
    if not exists(select 1 from public.profiles p where p.id=v_owner and p.role=v_role and coalesce(p.employment_status,true) and p.deleted_at is null) then
      if p_assigned_to is null or not exists(select 1 from public.profiles p where p.id=p_assigned_to and p.role=v_role and coalesce(p.employment_status,true) and p.deleted_at is null) then
        raise exception 'Selecciona un responsable activo para el área.';
      end if;
      v_owner := p_assigned_to;
      insert into public.order_production_assignments(order_id,production_area_code,assigned_to,assigned_by)
        values(p_order_id,p_area_code,v_owner,v_actor)
        on conflict(order_id,production_area_code) do update set assigned_to=excluded.assigned_to,assigned_by=excluded.assigned_by,updated_at=now();
    end if;
  end if;
  update public.order_production_files set public_label=nullif(trim(coalesce(p_public_label,'')),''),
    production_area_code=nullif(trim(coalesce(p_area_code,'')),''), assigned_to=v_owner, updated_by=v_actor, updated_at=now()
    where id=p_file_id and order_id=p_order_id;
  update public.orders set updated_at=now(),updated_by=v_actor where id=p_order_id returning * into v_updated;
  insert into public.order_events(order_id,actor_id,event_type,old_status,new_status,changes)
    values(p_order_id,v_actor,'designer_file_configuration_changed',v_order.status,v_order.status,
      jsonb_build_object('file_id',p_file_id,'filename',v_file.filename,'reference_name',nullif(trim(coalesce(p_public_label,'')),''),'area',p_area_code,'assigned_to',v_owner));
  return v_updated;
end; $$;
revoke all on function public.designer_configure_order_file(uuid,uuid,text,text,text,uuid) from public,anon;
grant execute on function public.designer_configure_order_file(uuid,uuid,text,text,text,uuid) to authenticated;

create or replace function public.designer_send_order_to_quote_with_files(p_order_id uuid,p_quote_id uuid)
returns public.orders language plpgsql security definer set search_path = '' as $$
declare v_actor uuid:=auth.uid(); v_order public.orders%rowtype; v_updated public.orders%rowtype; v_preview text; v_urls jsonb;
begin
  if v_actor is null or not exists(select 1 from public.profiles p where p.id=v_actor and p.role='designer' and coalesce(p.employment_status,true) and p.deleted_at is null) then raise exception 'Solo Diseño activo puede enviar a Caja.'; end if;
  select * into v_order from public.orders where id=p_order_id for update;
  if not found or v_order.designer_id is distinct from v_actor or v_order.status<>'in_Design' or coalesce(v_order.is_archived,false) or coalesce(v_order.is_archived_designer,false) then raise exception 'La orden no está disponible en Diseño.'; end if;
  if not exists(select 1 from public.profiles p where p.id=p_quote_id and p.role='quote' and coalesce(p.employment_status,true) and p.deleted_at is null) then raise exception 'Caja no disponible.'; end if;
  begin v_urls:=case when nullif(trim(coalesce(v_order.order_file_url,'')), '') is null then '[]'::jsonb when left(trim(v_order.order_file_url),1)='[' then v_order.order_file_url::jsonb else jsonb_build_array(v_order.order_file_url) end;
  exception when others then raise exception 'Los archivos de Diseño no son válidos.'; end;
  if jsonb_typeof(v_urls)<>'array' or jsonb_array_length(v_urls)=0 or exists(
    select 1 from jsonb_array_elements_text(v_urls) item(value)
    left join public.order_files f on f.order_id=p_order_id and f.category in ('design','production') and f.status='uploaded' and f.deleted_at is null and f.bucket='order-docs'
      and f.object_key like ('orders/'||p_order_id::text||'/%')
      and (('r2://'||f.bucket||'/'||f.object_key)=item.value or ('supabase://'||f.bucket||'/'||f.object_key)=item.value
        or (f.provider='supabase' and item.value ~ '^https?://[^/]+/storage/v1/object/(public|sign|authenticated)/order-docs/'
          and f.object_key=regexp_replace(item.value,'^https?://[^/]+/storage/v1/object/(?:public|sign|authenticated)/order-docs/([^?]+).*$','\1')))
    left join public.order_production_files pf on pf.order_id=p_order_id and (pf.url=item.value or pf.order_file_id=f.id)
    left join public.production_areas pa on pa.code=pf.production_area_code and pa.is_active
    left join public.order_production_assignments opa on opa.order_id=p_order_id and opa.production_area_code=pf.production_area_code
    left join public.profiles producer on producer.id=opa.assigned_to and producer.role=pa.producer_role and coalesce(producer.employment_status,true) and producer.deleted_at is null
    where f.id is null or pf.id is null or nullif(trim(coalesce(pf.public_label,'')),'') is null or pa.code is null or producer.id is null
  ) or exists (
    select 1 from public.order_files f
    where f.order_id=p_order_id and f.category in ('design','production') and f.status='uploaded' and f.deleted_at is null
      and f.bucket='order-docs' and f.object_key like ('orders/'||p_order_id::text||'/%')
      and not exists (
        select 1 from public.order_production_files pf
        join public.production_areas pa on pa.code=pf.production_area_code and pa.is_active
        join public.order_production_assignments opa on opa.order_id=p_order_id and opa.production_area_code=pf.production_area_code
        join public.profiles producer on producer.id=opa.assigned_to and producer.role=pa.producer_role and coalesce(producer.employment_status,true) and producer.deleted_at is null
        where pf.order_id=p_order_id and pf.order_file_id=f.id and nullif(trim(coalesce(pf.public_label,'')),'') is not null
      )
  ) then raise exception 'Configura nombre, área activa y responsable para todos los archivos antes de enviar a Caja.'; end if;
  v_preview:=nullif(trim(coalesce(v_order.preview_image,'')), '');
  if v_preview is null or not exists(select 1 from public.order_files f where f.order_id=p_order_id and f.category='preview' and f.status='uploaded' and f.deleted_at is null and f.bucket='order-previews' and f.object_key like ('orders/'||p_order_id::text||'/preview/%') and (('r2://'||f.bucket||'/'||f.object_key)=v_preview or ('supabase://'||f.bucket||'/'||f.object_key)=v_preview or (f.provider='supabase' and f.object_key=regexp_replace(v_preview,'^https?://[^/]+/storage/v1/object/(?:public|sign)/order-previews/([^?]+).*$','\1')))) then raise exception 'Adjunta un Voucher válido antes de enviar a Caja.'; end if;
  perform set_config('app.neonprint_order_command','on',true);
  update public.orders set status='in_Quote',quote_id=p_quote_id,return_reason=null,returned_to_designer_at=null,updated_at=now(),updated_by=v_actor where id=p_order_id returning * into v_updated;
  return v_updated;
end; $$;
revoke all on function public.designer_send_order_to_quote_with_files(uuid,uuid) from public,anon;
grant execute on function public.designer_send_order_to_quote_with_files(uuid,uuid) to authenticated;
