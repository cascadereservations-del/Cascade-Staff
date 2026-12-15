-- 20261215000000_v7_today_marks
-- v7 Today: three marks the app kept on the device only (V7_TODO_DECISION_SAVE, V7_TODO_PREP_SERVER, V7_TODO_ROOM_READY).
--   1. the Yes or No answer to a guest request on the Needs your answer card (owner and admin),
--   2. the Prepare before arrival ticks (every staff role that sees Today, laundry excepted),
--   3. Mark room ready as one tap with an undo (the staff roles that clean, plus owner and admin).
-- One small table, row level security on with no policy (no direct table access for anon or authenticated), and four SECURITY DEFINER functions
-- that check the caller through current_staff_access(), the same gate the app reads at sign-in. The app feature-detects every one of them: until this
-- release is applied it keeps the marks on the device, silently.
-- NOT APPLIED ANYWHERE. A release for the owner: review, apply to a branch, test with the ?demo-free app, then apply to production.
--
-- V7_TODO_SQL_ACCESS: this file assumes public.current_staff_access() returns the fields the app reads (role, disabled, session_current, property_ids)
-- as a row or as jsonb. Check its real signature before applying, and swap v7_staff_ctx() for the project's own role helper if there is one.

begin;

create table if not exists public.staff_stay_marks (
  property_id uuid not null,
  stay_key    text not null check (char_length(stay_key) between 1 and 80),   -- the stay uid, or the arrival day when a stay has none (CS.V7_stayKey)
  kind        text not null check (kind in ('prep_tick', 'answer', 'room_ready')),
  item_key    text not null check (char_length(item_key) between 1 and 300), -- the Prepare task id, the request key (date|words), or the day for room_ready
  value       text not null check (char_length(value) <= 20),                -- 'done', 'yes', 'no' or 'ready'
  updated_by  uuid not null default auth.uid(),
  updated_at  timestamptz not null default now(),
  primary key (property_id, stay_key, kind, item_key)
);
comment on table public.staff_stay_marks is 'v7 Today marks (Prepare ticks, request answers, room ready). Written and read only through the staff_*_v1 functions.';

alter table public.staff_stay_marks enable row level security;
revoke all on public.staff_stay_marks from anon, authenticated;
-- No policy on purpose: the functions below are the only way in, as with the other staff_*_v1 writes.

-- The caller's role and property, or nulls when the caller is not active staff.
create or replace function public.v7_staff_ctx(out role text, out property_id uuid)
language plpgsql stable security definer set search_path = public as $$
declare a jsonb;
begin
  select to_jsonb(x) into a from public.current_staff_access() x;   -- V7_TODO_SQL_ACCESS: see the header
  if a ? 'current_staff_access' then a := a -> 'current_staff_access'; end if; -- a function that returns jsonb comes back wrapped in its own name
  if a is null or coalesce((a ->> 'disabled')::boolean, false) or coalesce((a ->> 'session_current')::boolean, true) = false then return; end if;
  role := a ->> 'role';
  property_id := nullif(a -> 'property_ids' ->> 0, '')::uuid;
end $$;
revoke all on function public.v7_staff_ctx() from public, anon;

-- Read: {ok, ticks: {id: true}, answers: {key: 'yes'|'no'} (owner and admin only), room_ready: {day, at} | null}
create or replace function public.staff_stay_marks_v1(p_stay_key text, p_day date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare c record; t jsonb; a jsonb; r jsonb;
begin
  select * into c from public.v7_staff_ctx();
  if c.role is null or c.role not in ('owner', 'admin', 'finance', 'cleaner', 'inspector', 'maintenance') or c.property_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_authorized');
  end if;
  select coalesce(jsonb_object_agg(item_key, true), '{}'::jsonb) into t from public.staff_stay_marks
    where property_id = c.property_id and stay_key = p_stay_key and kind = 'prep_tick';
  if c.role in ('owner', 'admin') then
    select coalesce(jsonb_object_agg(item_key, value), '{}'::jsonb) into a from public.staff_stay_marks
      where property_id = c.property_id and stay_key = p_stay_key and kind = 'answer';
  else a := '{}'::jsonb; end if;
  if p_day is not null then
    select jsonb_build_object('day', item_key, 'at', updated_at) into r from public.staff_stay_marks
      where property_id = c.property_id and stay_key = p_day::text and kind = 'room_ready' and item_key = p_day::text;
  end if;
  return jsonb_build_object('ok', true, 'ticks', t, 'answers', a, 'room_ready', r);
end $$;

-- Prepare tick: done true adds it, false takes it off.
create or replace function public.staff_prep_tick_v1(p_stay_key text, p_item_id text, p_done boolean)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare c record;
begin
  select * into c from public.v7_staff_ctx();
  if c.role is null or c.role not in ('owner', 'admin', 'finance', 'cleaner', 'inspector', 'maintenance') or c.property_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_authorized');
  end if;
  if p_done then
    insert into public.staff_stay_marks (property_id, stay_key, kind, item_key, value) values (c.property_id, p_stay_key, 'prep_tick', p_item_id, 'done')
      on conflict (property_id, stay_key, kind, item_key) do update set value = 'done', updated_by = auth.uid(), updated_at = now();
  else
    delete from public.staff_stay_marks where property_id = c.property_id and stay_key = p_stay_key and kind = 'prep_tick' and item_key = p_item_id;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- A request's answer (owner and admin): 'yes', 'no', or null to take it back. The note itself is not changed here.
create or replace function public.staff_request_answer_v1(p_stay_key text, p_request_key text, p_answer text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare c record;
begin
  select * into c from public.v7_staff_ctx();
  if c.role is null or c.role not in ('owner', 'admin') or c.property_id is null then return jsonb_build_object('ok', false, 'reason', 'not_authorized'); end if;
  if p_answer is null then
    delete from public.staff_stay_marks where property_id = c.property_id and stay_key = p_stay_key and kind = 'answer' and item_key = p_request_key;
  elsif p_answer in ('yes', 'no') then
    insert into public.staff_stay_marks (property_id, stay_key, kind, item_key, value) values (c.property_id, p_stay_key, 'answer', p_request_key, p_answer)
      on conflict (property_id, stay_key, kind, item_key) do update set value = excluded.value, updated_by = auth.uid(), updated_at = now();
  else
    return jsonb_build_object('ok', false, 'reason', 'invalid_input');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Room ready for a day: ready true marks it, false is the undo. The admin ring reads it through staff_stay_marks_v1(p_day).
create or replace function public.staff_room_ready_v1(p_day date, p_ready boolean)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare c record; r jsonb;
begin
  select * into c from public.v7_staff_ctx();
  if c.role is null or c.role not in ('owner', 'admin', 'cleaner', 'inspector', 'maintenance') or c.property_id is null then
    return jsonb_build_object('ok', false, 'reason', 'not_authorized');
  end if;
  if p_day is null or p_day > (now() at time zone 'Asia/Manila')::date + 1 then return jsonb_build_object('ok', false, 'reason', 'invalid_input'); end if;
  if p_ready then
    insert into public.staff_stay_marks (property_id, stay_key, kind, item_key, value) values (c.property_id, p_day::text, 'room_ready', p_day::text, 'ready')
      on conflict (property_id, stay_key, kind, item_key) do update set value = 'ready', updated_by = auth.uid(), updated_at = now();
    r := jsonb_build_object('day', p_day::text, 'at', now());
  else
    delete from public.staff_stay_marks where property_id = c.property_id and stay_key = p_day::text and kind = 'room_ready';
  end if;
  return jsonb_build_object('ok', true, 'room_ready', r);
end $$;

revoke all on function public.staff_stay_marks_v1(text, date), public.staff_prep_tick_v1(text, text, boolean), public.staff_request_answer_v1(text, text, text), public.staff_room_ready_v1(date, boolean) from public, anon;
grant execute on function public.staff_stay_marks_v1(text, date), public.staff_prep_tick_v1(text, text, boolean), public.staff_request_answer_v1(text, text, text), public.staff_room_ready_v1(date, boolean) to authenticated;

commit;
