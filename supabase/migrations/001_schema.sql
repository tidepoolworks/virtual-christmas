-- Virtual Christmas: the whole schema, for a fresh Supabase project.
--
-- Security model
-- * No table is readable or writable by anon/authenticated (RLS on, grants revoked).
--   Every read goes through xm_load(p_key), which takes a guest's invite code or a host PIN.
-- * Every write is a SECURITY DEFINER function that checks the invite code or the bcrypt
--   host PIN. A host PIN identifies exactly one Christmas, and every host function is
--   scoped to it: a host can't read, change or delete another Christmas's data.
-- * Gift files live in the PRIVATE storage bucket `gifts`, with no storage policies. Only
--   the `gift-file` edge function (service role) touches it: it signs short-lived URLs for
--   a guest only once they have opened a gift addressed to them, and signs uploads only
--   for the host.
--
-- After running this, create your first Christmas (see the bottom of this file).

create extension if not exists pgcrypto with schema extensions;

-- ───────────────────────── tables ─────────────────────────
create table public.xm_christmases (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Christmas' check (length(title) <= 80),
  message text check (length(message) <= 400),  -- shown under the tree
  unwrap_after timestamptz,                     -- null = open any time
  public_url text check (length(public_url) <= 300), -- copied links point here
  pin_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.xm_people (
  id uuid primary key default gen_random_uuid(),
  christmas_id uuid not null references public.xm_christmases(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  invite_code text not null unique default encode(extensions.gen_random_bytes(8), 'hex'),
  -- Set to open on someone else's tree: their presents show on that person's link.
  family_id uuid references public.xm_people(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint xm_people_family_not_self check (family_id is null or family_id <> id)
);
create index on public.xm_people (christmas_id);

create table public.xm_gifts (
  id uuid primary key default gen_random_uuid(),
  christmas_id uuid not null references public.xm_christmases(id) on delete cascade,
  to_ids uuid[] not null default '{}',      -- one or more recipients
  from_names text[] not null default '{}',  -- one or more givers (free text)
  wrap text not null default 'red' check (length(wrap) <= 20),
  size text not null default 'medium' check (size in ('small','medium','large')),
  note text check (length(note) <= 400),    -- shown on the tag once opened
  label text check (length(label) <= 200),  -- host-only reminder of what's inside
  surprise text check (surprise in ('cookies')), -- effect when opened
  created_at timestamptz not null default now()
);
create index on public.xm_gifts (christmas_id);

create table public.xm_files (
  id uuid primary key default gen_random_uuid(),
  gift_id uuid not null references public.xm_gifts(id) on delete cascade,
  path text not null unique,
  name text not null,
  mime text,
  size bigint,
  -- 'picture': something to look at (shown big). 'real': the actual ticket or certificate,
  -- so the reveal leads with a big Download button. 'surprise': pops up after the effect.
  kind text not null default 'picture' check (kind in ('picture','real','surprise')),
  created_at timestamptz not null default now()
);

-- Each recipient unwraps their own copy of a shared gift.
create table public.xm_opens (
  gift_id uuid not null references public.xm_gifts(id) on delete cascade,
  person_id uuid not null references public.xm_people(id) on delete cascade,
  opened_at timestamptz not null default now(),
  primary key (gift_id, person_id)
);

do $$
declare t text;
begin
  foreach t in array array['xm_christmases','xm_people','xm_gifts','xm_files','xm_opens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated, public', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- ───────────────────────── private bucket ─────────────────────────
-- No storage policies at all: anon and authenticated can neither list nor read it.
insert into storage.buckets (id, name, public, file_size_limit)
values ('gifts', 'gifts', false, 52428800)
on conflict (id) do update set public = false;

-- ───────────────────────── helpers (service_role only) ─────────────────────────
-- The Christmas a host PIN belongs to, or null.
create function public.xm__host_cid(p_pin text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.xm_christmases
  where p_pin is not null and length(p_pin) between 1 and 200 and extensions.crypt(p_pin, pin_hash) = pin_hash
  limit 1
$$;

create function public.xm__host(p_pin text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid := public.xm__host_cid(p_pin);
begin
  if cid is null then raise exception 'Wrong host PIN' using errcode = '28000'; end if;
  return cid;
end $$;

-- Raises unless the gift belongs to the PIN's Christmas. Used by the edge function.
create function public.xm__host_gift(p_pin text, p_gift uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid := public.xm__host(p_pin);
begin
  if not exists (select 1 from public.xm_gifts where id = p_gift and christmas_id = cid) then
    raise exception 'No such gift' using errcode = 'P0002';
  end if;
  return p_gift;
end $$;

-- Raises unless the file's gift belongs to the PIN's Christmas. Returns its gift id.
create function public.xm__host_file(p_pin text, p_file uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid := public.xm__host(p_pin); g uuid;
begin
  select f.gift_id into g from public.xm_files f join public.xm_gifts x on x.id = f.gift_id
  where f.id = p_file and x.christmas_id = cid;
  if g is null then raise exception 'No such file' using errcode = 'P0002'; end if;
  return g;
end $$;

-- A guest by invite code. Someone on another person's family tree has no link of their own.
create function public.xm__guest(p_code text) returns public.xm_people
language plpgsql security definer set search_path = '' as $$
declare r public.xm_people;
begin
  select * into r from public.xm_people where invite_code = lower(trim(coalesce(p_code, ''))) and family_id is null;
  if r.id is null then raise exception 'That link isn''t valid any more. Ask whoever sent it for a new one.' using errcode = '28000'; end if;
  return r;
end $$;

-- The ids a link holder sees for: themself plus anyone on their family tree.
create function public.xm__household(p_me uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select array_agg(id) from public.xm_people where id = p_me or family_id = p_me
$$;

create function public.xm__kind(p text) returns text
language sql immutable set search_path = '' as $$
  select case when p in ('real','surprise') then p else 'picture' end
$$;

-- Files a key may see for one gift: the host of that gift's Christmas, or a recipient
-- (or their family-tree holder) who has opened it.
create function public.xm__files_for(p_key text, p_gift uuid) returns setof public.xm_files
language plpgsql security definer set search_path = '' as $$
declare cid uuid; me public.xm_people; hh uuid[];
begin
  -- Guest codes first: a plain lookup, so guests never cost a bcrypt pass.
  select * into me from public.xm_people where invite_code = lower(trim(coalesce(p_key, ''))) and family_id is null;
  if me.id is null then cid := public.xm__host_cid(p_key); end if;
  if cid is not null then
    if not exists (select 1 from public.xm_gifts where id = p_gift and christmas_id = cid) then
      raise exception 'No such gift' using errcode = '42501';
    end if;
    return query select * from public.xm_files where gift_id = p_gift order by created_at;
    return;
  end if;
  if me.id is null then me := public.xm__guest(p_key); end if;  -- raises "not valid"
  hh := public.xm__household(me.id);
  if not exists (select 1 from public.xm_opens o join public.xm_gifts g on g.id = o.gift_id
                 where o.gift_id = p_gift and o.person_id = any(hh) and o.person_id = any(g.to_ids)) then
    raise exception 'Unwrap it first' using errcode = '42501';
  end if;
  return query select * from public.xm_files where gift_id = p_gift order by created_at;
end $$;

-- ───────────────────────── read: everything in one call ─────────────────────────
create function public.xm_load(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me public.xm_people;
  cid uuid;
  c public.xm_christmases;
  hh uuid[];
begin
  select * into me from public.xm_people where invite_code = lower(trim(coalesce(p_key, ''))) and family_id is null;
  if me.id is null then cid := public.xm__host_cid(p_key); end if;
  if me.id is null and cid is null then
    raise exception 'That link isn''t valid any more. Ask whoever sent it for a new one.' using errcode = '28000';
  end if;

  if cid is not null then
    select * into c from public.xm_christmases where id = cid;
    return jsonb_build_object(
      'role', 'host',
      'now', now(),
      'settings', to_jsonb(c) - 'pin_hash',
      'people', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at) from public.xm_people p where p.christmas_id = cid), '[]'),
      'gifts', coalesce((select jsonb_agg(to_jsonb(g) || jsonb_build_object(
                  'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size, 'kind', f.kind) order by f.created_at)
                                     from public.xm_files f where f.gift_id = g.id), '[]'),
                  'opens', coalesce((select jsonb_agg(jsonb_build_object('person_id', o.person_id, 'opened_at', o.opened_at))
                                     from public.xm_opens o where o.gift_id = g.id), '[]'))
                order by g.created_at) from public.xm_gifts g where g.christmas_id = cid), '[]')
    );
  end if;

  -- A guest sees only gifts addressed to their household: never paths, labels or anyone's
  -- code. The note, surprise and file list come back only once a present is open.
  hh := public.xm__household(me.id);
  select * into c from public.xm_christmases where id = me.christmas_id;
  return jsonb_build_object(
    'role', 'guest',
    'now', now(),
    'me', jsonb_build_object('id', me.id, 'name', me.name),
    'family', (select coalesce(jsonb_agg(p.name order by p.id <> me.id, p.created_at), '[]') from public.xm_people p where p.id = any(hh)),
    'settings', jsonb_build_object('title', c.title, 'message', c.message, 'unwrap_after', c.unwrap_after),
    'gifts', coalesce((select jsonb_agg(x.j order by x.created_at) from (
              select g.created_at, jsonb_build_object(
                'id', g.id, 'wrap', g.wrap, 'size', g.size, 'from_names', g.from_names,
                'to_names', (select coalesce(jsonb_agg(p.name order by p.created_at), '[]') from public.xm_people p where p.id = any(g.to_ids)),
                'opened_at', o.opened_at,
                'note', case when o.opened_at is not null then g.note end,
                'surprise', case when o.opened_at is not null then g.surprise end,
                'files', case when o.opened_at is not null then
                  coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size, 'kind', f.kind) order by f.created_at)
                            from public.xm_files f where f.gift_id = g.id), '[]') end) as j
              from public.xm_gifts g
              left join lateral (select min(op.opened_at) as opened_at from public.xm_opens op
                                 where op.gift_id = g.id and op.person_id = any(hh) and op.person_id = any(g.to_ids)) o on true
              where g.christmas_id = me.christmas_id and g.to_ids && hh) x), '[]')
  );
end $$;

-- ───────────────────────── guest action ─────────────────────────
-- Mark a gift opened for every household member it's addressed to. Returns its note.
create function public.xm_open(p_code text, p_gift uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.xm_people := public.xm__guest(p_code); g public.xm_gifts; t timestamptz; hh uuid[];
begin
  hh := public.xm__household(me.id);
  select * into g from public.xm_gifts where id = p_gift and christmas_id = me.christmas_id and to_ids && hh;
  if g.id is null then raise exception 'That present isn''t yours to open'; end if;
  if (select unwrap_after from public.xm_christmases where id = me.christmas_id) > now() then
    raise exception 'Not yet! Presents unlock soon.';
  end if;
  insert into public.xm_opens (gift_id, person_id)
  select g.id, x from unnest(g.to_ids) x where x = any(hh)
  on conflict (gift_id, person_id) do nothing;
  select min(opened_at) into t from public.xm_opens where gift_id = g.id and person_id = any(hh);
  return jsonb_build_object('opened_at', t, 'note', g.note, 'surprise', g.surprise,
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size, 'kind', f.kind) order by f.created_at)
                       from public.xm_files f where f.gift_id = g.id), '[]'));
end $$;

-- ───────────────────────── host ─────────────────────────
create function public.xm_host_set_pin(p_pin text, p_new_pin text) returns void
language plpgsql security definer set search_path = '' as $$
declare cid uuid := public.xm__host(p_pin);
begin
  if length(coalesce(p_new_pin, '')) < 8 then raise exception 'New PIN must be at least 8 characters'; end if;
  if length(p_new_pin) > 200 then raise exception 'New PIN is too long'; end if;
  if exists (select 1 from public.xm_christmases where id <> cid and extensions.crypt(p_new_pin, pin_hash) = pin_hash) then
    raise exception 'Pick a different PIN';
  end if;
  update public.xm_christmases set pin_hash = extensions.crypt(p_new_pin, extensions.gen_salt('bf', 10)) where id = cid;
end $$;

create function public.xm_host_update_settings(p_pin text, p_patch jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare cid uuid := public.xm__host(p_pin);
begin
  update public.xm_christmases c set
    (title, message, unwrap_after, public_url, updated_at) =
    (select coalesce(nullif(trim(r.title), ''), 'Christmas'), nullif(trim(r.message), ''), r.unwrap_after,
            nullif(trim(r.public_url), ''), now()
     from jsonb_populate_record(c, p_patch - 'pin_hash' - 'id') r)
  where c.id = cid;
end $$;

create function public.xm_host_save_person(p_pin text, p_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid := public.xm__host(p_pin); v uuid;
begin
  if coalesce(trim(p_name), '') = '' then raise exception 'Name is required'; end if;
  if p_id is null then
    insert into public.xm_people (name, christmas_id) values (trim(p_name), cid) returning id into v;
  else
    update public.xm_people set name = trim(p_name) where id = p_id and christmas_id = cid returning id into v;
  end if;
  return v;
end $$;

create function public.xm_host_delete_person(p_pin text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare cid uuid := public.xm__host(p_pin);
begin
  -- Anyone on this person's tree gets their own tree back, with a fresh link.
  update public.xm_people set family_id = null, invite_code = encode(extensions.gen_random_bytes(8), 'hex')
  where family_id = p_id and christmas_id = cid;
  delete from public.xm_people where id = p_id and christmas_id = cid;
  update public.xm_gifts set to_ids = array_remove(to_ids, p_id) where christmas_id = cid and p_id = any(to_ids);
end $$;

-- A fresh link for someone; the old one stops working at once.
create function public.xm_host_new_code(p_pin text, p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare cid uuid := public.xm__host(p_pin); v text;
begin
  update public.xm_people set invite_code = encode(extensions.gen_random_bytes(8), 'hex')
  where id = p_id and christmas_id = cid returning invite_code into v;
  return v;
end $$;

-- Put someone on another person's family tree (p_family) or give them their own (null).
create function public.xm_host_set_family(p_pin text, p_id uuid, p_family uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare cid uuid := public.xm__host(p_pin);
begin
  if not exists (select 1 from public.xm_people where id = p_id and christmas_id = cid) then
    raise exception 'No such person';
  end if;
  if p_family is not null then
    if p_family = p_id then raise exception 'Pick someone else''s tree'; end if;
    if not exists (select 1 from public.xm_people where id = p_family and christmas_id = cid and family_id is null) then
      raise exception 'That tree belongs to someone on another family''s tree';
    end if;
    if exists (select 1 from public.xm_people where family_id = p_id) then
      raise exception 'Others open on this person''s tree. Move them first.';
    end if;
  end if;
  update public.xm_people set family_id = p_family,
    invite_code = encode(extensions.gen_random_bytes(8), 'hex')
  where id = p_id and family_id is distinct from p_family;
end $$;

create function public.xm_host_save_gift(p_pin text, p_id uuid, p_row jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid := public.xm__host(p_pin); v uuid; r public.xm_gifts;
begin
  r := jsonb_populate_record(null::public.xm_gifts, p_row);
  if coalesce(cardinality(r.to_ids), 0) = 0 then raise exception 'Pick who it''s for'; end if;
  if cardinality(r.to_ids) > 50 or coalesce(cardinality(r.from_names), 0) > 20 then raise exception 'Too many names'; end if;
  if exists (select 1 from unnest(r.to_ids) t
             where not exists (select 1 from public.xm_people p where p.id = t and p.christmas_id = cid)) then
    raise exception 'Pick people from this Christmas';
  end if;
  r.from_names := array(select left(trim(x), 60) from unnest(coalesce(r.from_names, '{}')) x where trim(x) <> '');
  if p_id is null then
    insert into public.xm_gifts (christmas_id, to_ids, from_names, wrap, size, note, label, surprise)
    values (cid, r.to_ids, r.from_names, coalesce(r.wrap, 'red'), coalesce(r.size, 'medium'), nullif(trim(r.note), ''), nullif(trim(r.label), ''), nullif(r.surprise, ''))
    returning id into v;
  else
    update public.xm_gifts set to_ids = r.to_ids, from_names = r.from_names, wrap = coalesce(r.wrap, wrap),
      size = coalesce(r.size, size), note = nullif(trim(r.note), ''), label = nullif(trim(r.label), ''),
      surprise = nullif(r.surprise, '')
    where id = p_id and christmas_id = cid returning id into v;
  end if;
  return v;
end $$;

-- Called by the host page after a signed upload finishes.
create function public.xm_host_add_file(p_pin text, p_gift uuid, p_path text, p_name text, p_mime text, p_size bigint, p_kind text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  perform public.xm__host_gift(p_pin, p_gift);
  -- Only the shape the edge function issues: <gift>/<uuid>/<safe name>. No "..", no
  -- other gift or bucket, and the upload must actually exist.
  if p_path !~ ('^' || p_gift::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9_.-]{1,80}$')
     or position('..' in p_path) > 0 then
    raise exception 'Path does not match gift';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'gifts' and name = p_path) then
    raise exception 'Upload not found';
  end if;
  insert into public.xm_files (gift_id, path, name, mime, size, kind)
  values (p_gift, p_path, left(p_name, 200), left(p_mime, 100), p_size, public.xm__kind(p_kind))
  returning id into v;
  return v;
end $$;

create function public.xm_host_set_file_kind(p_pin text, p_file uuid, p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.xm__host_file(p_pin, p_file);
  update public.xm_files set kind = public.xm__kind(p_kind) where id = p_file;
end $$;

-- Reset someone's open (handy for testing, or to let them rip it again).
create function public.xm_host_reset_open(p_pin text, p_gift uuid, p_person uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.xm__host_gift(p_pin, p_gift);
  delete from public.xm_opens where gift_id = p_gift and (p_person is null or person_id = p_person);
end $$;

-- ───────────────────────── setup (SQL editor only) ─────────────────────────
-- Creates a Christmas and returns its id. Not callable from the browser.
create function public.xm_create_christmas(p_title text, p_pin text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if length(coalesce(p_pin, '')) < 8 then raise exception 'PIN must be at least 8 characters'; end if;
  if exists (select 1 from public.xm_christmases where extensions.crypt(p_pin, pin_hash) = pin_hash) then
    raise exception 'Another Christmas already uses that PIN';
  end if;
  insert into public.xm_christmases (title, pin_hash)
  values (coalesce(nullif(trim(p_title), ''), 'Christmas'), extensions.crypt(p_pin, extensions.gen_salt('bf', 10)))
  returning id into v;
  return v;
end $$;

-- ───────────────────────── grants ─────────────────────────
-- Supabase grants EXECUTE on new functions to anon/authenticated by default, so each
-- function is revoked explicitly and only the browser-facing ones are granted back.
do $$
declare f text;
begin
  foreach f in array array[
    'xm__host_cid(text)', 'xm__host(text)', 'xm__host_gift(text,uuid)', 'xm__host_file(text,uuid)',
    'xm__guest(text)', 'xm__household(uuid)', 'xm__kind(text)', 'xm__files_for(text,uuid)',
    'xm_create_christmas(text,text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array[
    'xm_load(text)', 'xm_open(text,uuid)', 'xm_host_set_pin(text,text)', 'xm_host_update_settings(text,jsonb)',
    'xm_host_save_person(text,uuid,text)', 'xm_host_delete_person(text,uuid)', 'xm_host_new_code(text,uuid)',
    'xm_host_set_family(text,uuid,uuid)', 'xm_host_save_gift(text,uuid,jsonb)',
    'xm_host_add_file(text,uuid,text,text,text,bigint,text)', 'xm_host_set_file_kind(text,uuid,text)',
    'xm_host_reset_open(text,uuid,uuid)'] loop
    execute format('revoke execute on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated, service_role', f);
  end loop;
end $$;

-- ───────────────────────── your first Christmas ─────────────────────────
-- Run this yourself in the SQL editor, with your own title and a PIN of 8+ characters
-- (a short passphrase is best). The PIN is what signs you in to Host HQ.
--
--   select public.xm_create_christmas('Our Family Christmas', 'your-secret-passphrase');
