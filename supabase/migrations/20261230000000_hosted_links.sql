-- Links with a password. See docs/hosted-links.md.
-- Only the function `api` reaches any of this, as service_role. Every step that must not be split is one SQL function here.

/* ---------- Tables ---------- */

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  -- The person this team was made for. It makes sure that each person gets one, however many calls come at once.
  personal_of uuid unique references auth.users (id) on delete set null,
  -- When they last paid. Only mark_paid sets it. Empty means never. How long it lasts is in paid_until.
  paid_at timestamptz,
  polar_customer_id text unique,
  created_at timestamptz not null default now()
);

-- One row for each order, so that hearing about an order again changes nothing, also when a newer one came in between.
create table public.payments (
  polar_order_id text primary key,
  team_id uuid not null references public.teams (id) on delete cascade,
  paid_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index payments_team on public.payments (team_id);

create table public.members (
  team_id uuid not null references public.teams (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create index members_user on public.members (user_id, created_at);

-- The addon's tokens, kept only as SHA-256. A token ends with the membership it was made for.
create table public.tokens (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'),
  team_id uuid not null,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  foreign key (team_id, user_id) references public.members (team_id, user_id) on delete cascade
);
create index tokens_member on public.tokens (team_id, user_id);

-- Sign-ins of the addon that are under way. Both secrets are kept only as SHA-256.
create table public.connects (
  device_hash text primary key check (device_hash ~ '^[0-9a-f]{64}$'),
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  team_id uuid,
  user_id uuid,
  created_at timestamptz not null default now(),
  foreign key (team_id, user_id) references public.members (team_id, user_id) on delete cascade
);
create index connects_member on public.connects (team_id, user_id);

create table public.shares (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{24}$'),
  team_id uuid not null references public.teams (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  -- The Storybook it came from: a random id that the addon made. It opens nothing.
  project text not null check (project ~ '^[A-Za-z0-9_-]{16,40}$'),
  name text not null check (char_length(name) between 1 and 120),
  slug text not null check (char_length(slug) between 1 and 80),
  password_hash text not null,
  -- Signs the passes that replace the password. It changes with the password, so old passes stop working.
  pass_key text not null,
  -- The copy that is online. Empty until the first upload is done.
  file text,
  screens int not null default 0,
  bytes int not null default 0,
  -- An upload that isn't done yet. The copy above stays online meanwhile.
  next_file text,
  next_name text,
  next_screens int,
  next_bytes int,
  next_at timestamptz,
  views bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index shares_team on public.shares (team_id, updated_at desc);
create index shares_created_by on public.shares (created_by);
create index shares_next on public.shares (next_at) where next_file is not null;

-- Everything that is counted against guessing or flooding. `who` is a hash of an address, or an id.
create table public.attempts (
  id bigint generated always as identity primary key,
  what text not null,
  who text not null,
  at timestamptz not null default now()
);
create index attempts_what on public.attempts (what, at);
create index attempts_at on public.attempts (at);

-- Files to remove. SQL can't remove a stored file, only the storage API can, so the function works through this list.
create table public.trash (
  file text primary key,
  added_at timestamptz not null default now(),
  swept_at timestamptz
);

/* ---------- Nobody but the server ---------- */

alter table public.teams enable row level security;
alter table public.payments enable row level security;
alter table public.members enable row level security;
alter table public.tokens enable row level security;
alter table public.connects enable row level security;
alter table public.shares enable row level security;
alter table public.attempts enable row level security;
alter table public.trash enable row level security;

-- Before the functions below are made, so that they never have a right to take away. The revokes at the end are a second lock.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
-- PUBLIC gets execute from a built-in default, which can only be taken away for all schemas at once.
alter default privileges revoke execute on functions from public;

/* ---------- Files that nobody needs any more ---------- */

-- Also runs when a team goes and takes its links along.
create function public.trash_share_files() returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public.trash (file) select f from unnest(array[old.file, old.next_file]) f where f is not null on conflict do nothing;
  return null;
end $$;
create trigger trash_share_files after delete on public.shares for each row execute function public.trash_share_files();

/* ---------- Paying ---------- */

/** The one place that says how long a payment lasts. Null for a team that never paid. */
create function public.paid_until(p_paid_at timestamptz) returns timestamptz language sql stable set search_path = '' as $$
  select p_paid_at + interval '1 year'
$$;

/**
 * For the checkout. True when the order is new. The same order again changes nothing, and an older order never takes time away.
 * It throws for a team that doesn't exist and for an order that belongs to another team.
 */
create function public.mark_paid(p_team uuid, p_order text, p_paid_at timestamptz) returns boolean language plpgsql set search_path = '' as $$
begin
  insert into public.payments (polar_order_id, team_id, paid_at) values (p_order, p_team, p_paid_at) on conflict do nothing;
  if not found then
    if not exists (select from public.payments where polar_order_id = p_order and team_id = p_team) then raise exception 'This order belongs to another team'; end if;
    return false;
  end if;
  -- greatest skips an empty value. A clock that runs ahead can't give more than a year.
  update public.teams set paid_at = greatest(paid_at, least(p_paid_at, now())) where id = p_team;
  return true;
end $$;

/* ---------- People, teams and tokens ---------- */

create function public.account_json(p_team uuid, p_user uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('user', m.user_id, 'name', m.name, 'team', t.id, 'teamName', t.name, 'paid', coalesce(public.paid_until(t.paid_at) > now(), false), 'until', public.paid_until(t.paid_at))
  from public.members m join public.teams t on t.id = m.team_id where m.team_id = p_team and m.user_id = p_user
$$;

/** The person's team. Makes a personal one the first time, once, also when two calls come together. */
create function public.ensure_account(p_user uuid, p_name text) returns jsonb language plpgsql set search_path = '' as $$
declare v_team uuid;
begin
  select team_id into v_team from public.members where user_id = p_user order by created_at, team_id limit 1;
  if v_team is null then
    insert into public.teams (name, personal_of) values (p_name, p_user) on conflict (personal_of) do nothing;
    select id into v_team from public.teams where personal_of = p_user;
    insert into public.members (team_id, user_id, name) values (v_team, p_user, p_name) on conflict do nothing;
  else
    update public.members set name = p_name where user_id = p_user and name <> p_name;
  end if;
  return public.account_json(v_team, p_user);
end $$;

/** Whose token this is. Null when it doesn't exist or wasn't used for 90 days. */
create function public.use_token(p_hash text) returns jsonb language plpgsql set search_path = '' as $$
declare v public.tokens;
begin
  update public.tokens set last_used_at = now() where hash = p_hash and last_used_at > now() - interval '90 days' returning * into v;
  if not found then return null; end if;
  return public.account_json(v.team_id, v.user_id);
end $$;

create function public.drop_token(p_hash text) returns void language sql set search_path = '' as $$
  delete from public.tokens where hash = p_hash
$$;

/** Signs out every Storybook of one person, also one that is connecting right now. */
create function public.drop_tokens(p_user uuid) returns void language sql set search_path = '' as $$
  delete from public.connects where user_id = p_user;
  delete from public.tokens where user_id = p_user
$$;

/* ---------- Connecting the addon ---------- */

/** False when the code is taken. Then the server tries another one. */
create function public.start_connect(p_device_hash text, p_code_hash text) returns boolean language plpgsql set search_path = '' as $$
begin
  delete from public.connects where code_hash = p_code_hash and created_at <= now() - interval '10 minutes';
  insert into public.connects (device_hash, code_hash) values (p_device_hash, p_code_hash) on conflict do nothing;
  return found;
end $$;

/** When a code that still waits was made, or null. */
create function public.find_connect(p_code_hash text) returns timestamptz language sql stable set search_path = '' as $$
  select created_at from public.connects where code_hash = p_code_hash and user_id is null and created_at > now() - interval '10 minutes'
$$;

/** The first person to approve wins. The same person may press twice. */
create function public.approve_connect(p_code_hash text, p_team uuid, p_user uuid) returns boolean language plpgsql set search_path = '' as $$
begin
  update public.connects set team_id = p_team, user_id = p_user
  where code_hash = p_code_hash and (user_id is null or user_id = p_user) and created_at > now() - interval '10 minutes';
  return found;
end $$;

/** Removing the row and making the token is one step, so a device code gives one token at most. */
create function public.poll_connect(p_device_hash text, p_token_hash text) returns jsonb language plpgsql set search_path = '' as $$
declare v public.connects;
begin
  delete from public.connects where device_hash = p_device_hash and user_id is not null and created_at > now() - interval '10 minutes' returning * into v;
  if found then
    insert into public.tokens (hash, team_id, user_id) values (p_token_hash, v.team_id, v.user_id);
    return jsonb_build_object('status', 'done', 'account', public.account_json(v.team_id, v.user_id));
  end if;
  if exists (select from public.connects where device_hash = p_device_hash and created_at > now() - interval '10 minutes') then
    return jsonb_build_object('status', 'waiting');
  end if;
  return jsonb_build_object('status', 'gone');
end $$;

/* ---------- Counting ---------- */

/**
 * Counts one try and gives its id, or null when there were too many. The lock makes tries for the same thing wait for each other,
 * so a hundred at once can't all see "nine so far". A refused try isn't written down, so a lock ends by itself.
 * p_all_max is the cap for everybody together. It holds also when somebody makes up a new address each time.
 */
create function public.count_try(p_what text, p_who text, p_max int, p_minutes int, p_all_max int, p_all_minutes int) returns bigint language plpgsql set search_path = '' as $$
declare v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(case when p_all_max is null then p_what || ' ' || p_who else p_what end, 0));
  -- clock_timestamp, because now() is the moment before the wait for the lock.
  if (select count(*) from public.attempts where what = p_what and who = p_who and at > clock_timestamp() - make_interval(mins => p_minutes)) >= p_max then return null; end if;
  if p_all_max is not null and (select count(*) from public.attempts where what = p_what and at > clock_timestamp() - make_interval(mins => p_all_minutes)) >= p_all_max then return null; end if;
  insert into public.attempts (what, who, at) values (p_what, p_who, clock_timestamp()) returning id into v_id;
  return v_id;
end $$;

/** The try was right after all, so it doesn't count. */
create function public.forgive_try(p_id bigint) returns void language sql set search_path = '' as $$
  delete from public.attempts where id = p_id
$$;

/* ---------- Links ---------- */

create function public.list_shares(p_team uuid) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'project', project, 'name', name, 'slug', slug, 'screens', screens, 'bytes', bytes, 'views', views, 'createdAt', created_at, 'updatedAt', updated_at)
    order by updated_at desc, id), '[]')
  from public.shares where team_id = p_team and file is not null
$$;

/** ok, not_paid, too_many (100 links), too_many_projects (10) or unfinished (10 uploads that never ended). */
create function public.create_share(p_id text, p_team uuid, p_user uuid, p_project text, p_name text, p_slug text, p_password_hash text, p_pass_key text, p_screens int, p_bytes int, p_file text)
returns text language plpgsql set search_path = '' as $$
declare v_until timestamptz; v_all int; v_open int; v_others int;
begin
  -- The lock on the team keeps two calls at once from both taking the last place.
  select public.paid_until(paid_at) into v_until from public.teams where id = p_team for update;
  if v_until is null or v_until <= now() then return 'not_paid'; end if;
  select count(*), count(*) filter (where file is null), count(distinct project) filter (where project <> p_project) into v_all, v_open, v_others from public.shares where team_id = p_team;
  if v_all >= 100 then return 'too_many'; end if;
  if v_others >= 10 then return 'too_many_projects'; end if;
  if v_open >= 10 then return 'unfinished'; end if;
  insert into public.shares (id, team_id, created_by, project, name, slug, password_hash, pass_key, next_file, next_name, next_screens, next_bytes, next_at)
  values (p_id, p_team, p_user, p_project, p_name, p_slug, p_password_hash, p_pass_key, p_file, p_name, p_screens, p_bytes, now());
  return 'ok';
end $$;

/** ok, gone or not_paid. A newer upload replaces one that isn't done. */
create function public.start_update(p_id text, p_team uuid, p_name text, p_screens int, p_bytes int, p_file text) returns text language plpgsql set search_path = '' as $$
declare v_old text;
begin
  if not exists (select from public.teams where id = p_team and public.paid_until(paid_at) > now()) then return 'not_paid'; end if;
  select next_file into v_old from public.shares where id = p_id and team_id = p_team for update;
  if not found then return 'gone'; end if;
  if v_old is not null then insert into public.trash (file) values (v_old) on conflict do nothing; end if;
  update public.shares set next_file = p_file, next_name = p_name, next_screens = p_screens, next_bytes = p_bytes, next_at = now() where id = p_id;
  return 'ok';
end $$;

create function public.find_upload(p_id text, p_team uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('online', file is not null, 'file', next_file, 'bytes', next_bytes) from public.shares where id = p_id and team_id = p_team
$$;

/** Puts the new copy online. False when another upload replaced this one meanwhile. */
create function public.finish_upload(p_id text, p_team uuid, p_file text) returns boolean language plpgsql set search_path = '' as $$
declare v_old text;
begin
  select file into v_old from public.shares where id = p_id and team_id = p_team and next_file = p_file for update;
  if not found then return false; end if;
  if v_old is not null then insert into public.trash (file) values (v_old) on conflict do nothing; end if;
  update public.shares set file = next_file, name = next_name, screens = next_screens, bytes = next_bytes, updated_at = now(),
    next_file = null, next_name = null, next_screens = null, next_bytes = null, next_at = null
  where id = p_id;
  return true;
end $$;

/** For an upload that can't be used. A link that never had a copy goes with it. */
create function public.drop_upload(p_id text, p_team uuid, p_file text) returns void language plpgsql set search_path = '' as $$
begin
  delete from public.shares where id = p_id and team_id = p_team and next_file = p_file and file is null;
  if found then return; end if;
  update public.shares set next_file = null, next_name = null, next_screens = null, next_bytes = null, next_at = null where id = p_id and team_id = p_team and next_file = p_file;
  if found then insert into public.trash (file) values (p_file) on conflict do nothing; end if;
end $$;

create function public.set_password(p_id text, p_team uuid, p_password_hash text, p_pass_key text) returns boolean language plpgsql set search_path = '' as $$
begin
  update public.shares set password_hash = p_password_hash, pass_key = p_pass_key where id = p_id and team_id = p_team;
  return found;
end $$;

/** The files to remove, or null when the team has no such link. */
create function public.delete_share(p_id text, p_team uuid) returns jsonb language sql set search_path = '' as $$
  delete from public.shares where id = p_id and team_id = p_team returning to_jsonb(array_remove(array[file, next_file], null))
$$;

/** Null for a link that isn't there, isn't finished, or whose team's year is over: from outside they are the same. */
create function public.open_share(p_id text) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('name', s.name, 'file', file, 'passwordHash', password_hash, 'passKey', pass_key)
  from public.shares s join public.teams t on t.id = s.team_id where s.id = p_id and file is not null and public.paid_until(t.paid_at) > now()
$$;

create function public.add_view(p_id text) returns void language sql set search_path = '' as $$
  update public.shares set views = views + 1 where id = p_id
$$;

/* ---------- Cleaning up ---------- */

/** Removes rows only. Files of what goes away land in the trash, for the function to remove. */
create function public.clean_up() returns void language plpgsql set search_path = '' as $$
begin
  delete from public.connects where created_at <= now() - interval '10 minutes';
  delete from public.attempts where at < now() - interval '2 hours';
  delete from public.tokens where last_used_at <= now() - interval '90 days';
  -- An upload address works for 2 hours, so after 3 nothing can still arrive.
  delete from public.shares where file is null and next_at < now() - interval '3 hours';
  with late as (
    select id, next_file from public.shares where next_at < now() - interval '3 hours' for update skip locked
  ), cleared as (
    update public.shares s set next_file = null, next_name = null, next_screens = null, next_bytes = null, next_at = null from late where s.id = late.id returning late.next_file
  )
  insert into public.trash (file) select next_file from cleared on conflict do nothing;
  -- Paying again within 30 days brings the links back. The lock makes a payment that comes in right now wait, or be seen.
  with over as (
    select id from public.teams where public.paid_until(paid_at) < now() - interval '30 days' for update skip locked
  )
  delete from public.shares s using over where s.team_id = over.id;
  -- Somebody who deletes their account takes their team along, unless others are in it.
  delete from public.teams t where created_at < now() - interval '1 hour' and not exists (select from public.members m where m.team_id = t.id);
end $$;

/**
 * Files to remove now. Each is handed out twice: once after 2 minutes, when nobody is still downloading it, and again after 3 hours,
 * because its upload address may have been used in between. The second time is `last`: then the row can go too.
 */
create function public.take_trash(p_limit int) returns jsonb language sql set search_path = '' as $$
  with picked as (
    select file from public.trash
    where (swept_at is null and added_at < now() - interval '2 minutes') or added_at < now() - interval '3 hours'
    order by added_at limit p_limit for update skip locked
  ), marked as (
    update public.trash t set swept_at = now() from picked where t.file = picked.file returning t.file, t.added_at < now() - interval '3 hours' as last
  )
  select coalesce(jsonb_agg(jsonb_build_object('file', file, 'last', last)), '[]') from marked
$$;

create function public.drop_trash(p_files text[]) returns void language sql set search_path = '' as $$
  delete from public.trash where file = any (p_files)
$$;

/* ---------- Rights ---------- */

revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

/* ---------- File storage ---------- */

-- Private, and with no policies: a file is reached only through an address that the server signs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shares', 'shares', false, 20 * 1024 * 1024, array['application/gzip'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

/* ---------- Every hour ---------- */

-- Without pg_cron the function `api` calls clean_up now and then by itself.
do $$
begin
  if exists (select from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('hosted-links-clean-up', '17 * * * *', 'select public.clean_up()');
  end if;
exception when others then
  raise notice 'No hourly clean-up: %', sqlerrm;
end $$;
