-- F1-03: less notification noise.
--
-- 1. Nobody keeps a notification in their bell for an action they performed themselves.
--    notify_many still inserts the actor's row, but as a toast-only row (read, soft-deleted,
--    metadata.delivery = 'toast'). Realtime still delivers it, so the actor keeps the instant
--    "done" confirmation toast, while the bell, the archive and the unread badge never show it.
--    The actor is the caller (auth.uid()) or the user named in metadata actor_id / authorized_by /
--    assigned_by, the same rule browser push already uses.
-- 2. The producer's intermediate step (in_Termination) no longer notifies anyone: "lista para
--    entrega" arrived 30 seconds before "completada" for the same moment. in_Completed keeps it.
-- 3. Production users are not notified when the order is delivered: their part ended earlier.
--
-- notify_many is recreated with the same signature, SECURITY DEFINER and search_path, so owner
-- and grants stay as they are. handle_order_change_notification is patched in place from its live
-- definition; each patch must match exactly once or the migration fails.

create or replace function public.notify_many(
  p_recipients uuid[],
  p_type text,
  p_title text,
  p_message text,
  p_order_id uuid,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  recipient uuid;
  nid uuid;
  event_kind text := coalesce(p_metadata->>'event_kind', '');
  event_id text := coalesce(p_metadata->>'event_id', '');
  caller_id uuid := auth.uid();
  suppress_semi_admin_creation_notice boolean := false;
  is_own_action boolean;
begin
  if p_type in ('new_order', 'order_assigned')
    and event_kind in ('order_created', 'designer_assigned_confirmation', 'quote_assignment_confirmation')
    and caller_id is not null then
    select exists (
      select 1
      from public.profiles profile
      where profile.id = caller_id
        and profile.role = 'semi_admin'
        and coalesce(profile.employment_status, true)
        and profile.deleted_at is null
    ) into suppress_semi_admin_creation_notice;
  end if;

  foreach recipient in array coalesce(p_recipients, array[]::uuid[]) loop
    if recipient is not null
      and not (suppress_semi_admin_creation_notice and recipient = caller_id) then
      is_own_action := coalesce(recipient = caller_id, false)
        or recipient::text in (
          coalesce(p_metadata->>'actor_id', ''),
          coalesce(p_metadata->>'authorized_by', ''),
          coalesce(p_metadata->>'assigned_by', '')
        );

      if is_own_action then
        -- One confirmation toast per action, never kept in the bell.
        if not exists (
          select 1
          from public.notifications
          where user_id = recipient
            and type = p_type
            and order_id is not distinct from p_order_id
            and title = p_title
            and coalesce(metadata->>'event_kind', '') = event_kind
            and created_at > now() - interval '10 seconds'
        ) then
          insert into public.notifications (user_id, type, title, message, order_id, metadata, is_read, deleted_at)
          values (
            recipient,
            p_type,
            p_title,
            p_message,
            p_order_id,
            coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object('delivery', 'toast', 'actor_id', recipient),
            true,
            now()
          );
        end if;
        continue;
      end if;

      select id into nid
      from public.notifications
      where user_id = recipient
        and type = p_type
        and order_id is not distinct from p_order_id
        and title = p_title
        and message = p_message
        and coalesce(metadata->>'event_kind', '') = event_kind
        and coalesce(metadata->>'event_id', '') = event_id
        and (deleted_at is not null or coalesce(is_archived, false) = true)
      order by created_at desc
      limit 1;

      if nid is null then
        select id into nid
        from public.notifications
        where user_id = recipient
          and type = p_type
          and order_id is not distinct from p_order_id
          and title = p_title
          and message = p_message
          and coalesce(metadata->>'event_kind', '') = event_kind
          and coalesce(metadata->>'event_id', '') = event_id
          and deleted_at is null
          and coalesce(is_archived, false) = false
          and created_at > now() - interval '10 minutes'
        order by created_at desc
        limit 1;
      end if;

      if nid is null then
        insert into public.notifications (user_id, type, title, message, order_id, metadata)
        values (recipient, p_type, p_title, p_message, p_order_id, coalesce(p_metadata, '{}'::jsonb));
      end if;
    end if;
  end loop;
end;
$function$;

do $$
declare
  v_def text := pg_get_functiondef('public.handle_order_change_notification()'::regprocedure);
  v_old_status constant text := 'new.status not in (''cancelled'', ''in_Production'')';
  v_new_status constant text := 'new.status not in (''cancelled'', ''in_Production'', ''in_Termination'')';
  v_old_recipients constant text :=
    'array_remove(designer_recipients || array[new.seller_id, new.created_by, actor_id] || admins || production_users, null),';
  v_new_recipients constant text :=
    'array_remove(designer_recipients || array[new.seller_id, new.created_by, actor_id] || admins'
    || ' || case when new.status = ''in_Delivered'' then array[]::uuid[] else production_users end, null),';
begin
  if (length(v_def) - length(replace(v_def, v_old_status, ''))) <> length(v_old_status) then
    raise exception 'status notice condition not found exactly once in handle_order_change_notification';
  end if;
  if (length(v_def) - length(replace(v_def, v_old_recipients, ''))) <> length(v_old_recipients) then
    raise exception 'status notice recipients not found exactly once in handle_order_change_notification';
  end if;
  execute replace(replace(v_def, v_old_status, v_new_status), v_old_recipients, v_new_recipients);
end;
$$;
