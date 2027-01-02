-- Clients comment and approve through a link, versions of a link, teammates, and one free link for 30 days. See docs/hosted-links.md.
-- As before: only the function `api` reaches any of this, and every step that must not be split is one SQL function.

/* ---------- Tables ---------- */

alter table public.members
  add column role text not null default 'member' check (role in ('owner', 'member')),
  -- The team somebody works in right now is the one they picked last.
  add column picked_at timestamptz;
update public.members m set role = 'owner' from public.teams t where t.id = m.team_id and t.personal_of = m.user_id;
create unique index members_owner on public.members (team_id) where role = 'owner';

-- One person for each invitation. The secret is kept only as SHA-256.
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  hash text not null unique check (hash ~ '^[0-9a-f]{64}$'),
  team_id uuid not null,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  -- It ends with the membership of whoever made it.
  foreign key (team_id, created_by) references public.members (team_id, user_id) on delete cascade
);
create index invites_team on public.invites (team_id, created_by);

alter table public.shares
  alter column password_hash drop not null,
  -- For a link made without the Team plan: how long it stays online by itself. Empty for a paid one.
  add column free_until timestamptz,
  -- The number of the copy that is online.
  add column version int not null default 0;
update public.shares set version = 1 where file is not null;

-- Every copy that was ever online. Without a file it is only the record: when, by whom, and who approved it.
create table public.versions (
  share_id text not null references public.shares (id) on delete cascade,
  n int not null check (n > 0),
  file text,
  name text not null,
  screens int not null,
  bytes int not null,
  by_name text,
  created_at timestamptz not null default now(),
  primary key (share_id, n)
);
insert into public.versions (share_id, n, file, name, screens, bytes, created_at) select id, 1, file, name, screens, bytes, updated_at from public.shares where file is not null;

-- Somebody who looks at one link and has a name there. A client typed it. A teammate has user_id, and gets in without the password.
create table public.guests (
  hash text primary key check (hash ~ '^[0-9a-f]{64}$'),
  id uuid not null unique default gen_random_uuid(),
  share_id text not null references public.shares (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  team_id uuid,
  user_id uuid,
  created_at timestamptz not null default now(),
  check ((team_id is null) = (user_id is null)),
  foreign key (team_id, user_id) references public.members (team_id, user_id) on delete cascade
);
create index guests_share on public.guests (share_id);
create index guests_member on public.guests (team_id, user_id) where user_id is not null;

create table public.comments (
  id text primary key check (id ~ '^[0-9a-z]{16}$'),
  share_id text not null references public.shares (id) on delete cascade,
  version int not null,
  guest_id uuid references public.guests (id) on delete set null,
  by_name text not null,
  team boolean not null,
  screen text not null check (char_length(screen) between 1 and 80),
  x double precision not null check (x between 0 and 1),
  y double precision not null check (y between 0 and 1),
  scroll int check (scroll between 1 and 1000000),
  text text not null check (char_length(text) <= 4000),
  created_at timestamptz not null default now(),
  done_by text,
  done_at timestamptz,
  done_agent boolean not null default false,
  -- When it was last resolved or opened again. What is older than this is old news.
  turned_at timestamptz not null default now(),
  -- The last "done" that came from a Storybook. Its clock can run ahead, and then the same one would look new again after a reopen.
  done_seen timestamptz,
  -- The text is gone then. The row stays, so that Storybooks hear that the comment went.
  removed_at timestamptz
);
create index comments_share on public.comments (share_id, created_at);
create index comments_guest on public.comments (guest_id);

create table public.replies (
  id bigint generated always as identity primary key,
  comment_id text not null references public.comments (id) on delete cascade,
  guest_id uuid references public.guests (id) on delete set null,
  by_name text not null check (char_length(by_name) between 1 and 120),
  team boolean not null,
  agent boolean not null default false,
  text text not null check (char_length(text) between 1 and 4000),
  created_at timestamptz not null default now()
);
-- A Storybook sends the answers it has each time. This is how one that is known is told apart.
create unique index replies_once on public.replies (comment_id, created_at, by_name);
create index replies_guest on public.replies (guest_id);

create table public.approvals (
  id bigint generated always as identity primary key,
  share_id text not null references public.shares (id) on delete cascade,
  version int not null,
  guest_id uuid references public.guests (id) on delete set null,
  by_name text not null,
  team boolean not null,
  created_at timestamptz not null default now(),
  taken_back_at timestamptz
);
create unique index approvals_once on public.approvals (share_id, version, guest_id) where taken_back_at is null;
create index approvals_guest on public.approvals (guest_id);

alter table public.invites enable row level security;
alter table public.versions enable row level security;
alter table public.guests enable row level security;
alter table public.comments enable row level security;
alter table public.replies enable row level security;
alter table public.approvals enable row level security;

/* ---------- Files ---------- */

-- The copy that is online is in versions too.
create function public.trash_version_file() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.file is not null then insert into public.trash (file) values (old.file) on conflict do nothing; end if;
  return null;
end $$;
create trigger trash_version_file after delete on public.versions for each row execute function public.trash_version_file();

/* ---------- People and teams ---------- */

create or replace function public.account_json(p_team uuid, p_user uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('user', m.user_id, 'name', m.name, 'team', t.id, 'teamName', t.name, 'role', m.role, 'paid', coalesce(public.paid_until(t.paid_at) > now(), false), 'until', public.paid_until(t.paid_at))
  from public.members m join public.teams t on t.id = m.team_id where m.team_id = p_team and m.user_id = p_user
$$;

create or replace function public.ensure_account(p_user uuid, p_name text) returns jsonb language plpgsql set search_path = '' as $$
declare v_team uuid;
begin
  select team_id into v_team from public.members where user_id = p_user order by picked_at desc nulls last, created_at, team_id limit 1;
  if v_team is null then
    insert into public.teams (name, personal_of) values (p_name, p_user) on conflict (personal_of) do nothing;
    select id into v_team from public.teams where personal_of = p_user;
    insert into public.members (team_id, user_id, name, role) values (v_team, p_user, p_name, 'owner') on conflict do nothing;
  else
    update public.members set name = p_name where user_id = p_user and name <> p_name;
  end if;
  return public.account_json(v_team, p_user);
end $$;

create function public.list_teams(p_user uuid) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'role', m.role, 'paid', coalesce(public.paid_until(t.paid_at) > now(), false)) order by m.created_at, t.id), '[]')
  from public.members m join public.teams t on t.id = m.team_id where m.user_id = p_user
$$;

/** Also takes this person's Storybooks along, so that all of them work in the same team. */
create function public.pick_team(p_user uuid, p_team uuid) returns boolean language plpgsql set search_path = '' as $$
begin
  update public.members set picked_at = clock_timestamp() where user_id = p_user and team_id = p_team;
  if not found then return false; end if;
  update public.tokens set team_id = p_team where user_id = p_user and team_id <> p_team;
  update public.connects set team_id = p_team where user_id = p_user and team_id <> p_team;
  return true;
end $$;

create function public.team_json(p_team uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'members', (select jsonb_agg(jsonb_build_object('id', user_id, 'name', name, 'role', role) order by role = 'owner' desc, created_at, user_id) from public.members where team_id = p_team),
    'invites', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'createdAt', created_at, 'until', created_at + interval '7 days') order by created_at), '[]') from public.invites where team_id = p_team and created_at > now() - interval '7 days'))
$$;

create function public.name_team(p_team uuid, p_user uuid, p_name text) returns boolean language plpgsql set search_path = '' as $$
begin
  update public.teams t set name = p_name where t.id = p_team and exists (select from public.members m where m.team_id = t.id and m.user_id = p_user and m.role = 'owner');
  return found;
end $$;

/** ok, not_owner, not_paid or too_many: 50 people, invitations included. */
create function public.make_invite(p_team uuid, p_user uuid, p_hash text) returns text language plpgsql set search_path = '' as $$
declare v_until timestamptz;
begin
  select public.paid_until(paid_at) into v_until from public.teams where id = p_team for update;
  if not exists (select from public.members where team_id = p_team and user_id = p_user and role = 'owner') then return 'not_owner'; end if;
  if v_until is null or v_until <= now() then return 'not_paid'; end if;
  delete from public.invites where team_id = p_team and created_at <= now() - interval '7 days';
  if (select count(*) from public.members where team_id = p_team) + (select count(*) from public.invites where team_id = p_team) >= 50 then return 'too_many'; end if;
  insert into public.invites (hash, team_id, created_by) values (p_hash, p_team, p_user);
  return 'ok';
end $$;

create function public.drop_invite(p_team uuid, p_user uuid, p_id uuid) returns boolean language plpgsql set search_path = '' as $$
begin
  delete from public.invites i where i.id = p_id and i.team_id = p_team and exists (select from public.members m where m.team_id = p_team and m.user_id = p_user and m.role = 'owner');
  return found;
end $$;

create function public.find_invite(p_hash text) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('team', t.id, 'name', t.name, 'by', m.name)
  from public.invites i join public.teams t on t.id = i.team_id join public.members m on m.team_id = i.team_id and m.user_id = i.created_by
  where i.hash = p_hash and i.created_at > now() - interval '7 days'
$$;

/** Uses the invitation up. Somebody who is in the team already doesn't use it. Null when it is gone. */
create function public.join_team(p_hash text, p_user uuid, p_name text) returns jsonb language plpgsql set search_path = '' as $$
declare v_team uuid;
begin
  select team_id into v_team from public.invites where hash = p_hash and created_at > now() - interval '7 days' for update;
  if v_team is null then return null; end if;
  if not exists (select from public.members where team_id = v_team and user_id = p_user) then
    delete from public.invites where hash = p_hash;
    insert into public.members (team_id, user_id, name) values (v_team, p_user, p_name) on conflict do nothing;
  end if;
  perform public.pick_team(p_user, v_team);
  return public.account_json(v_team, p_user);
end $$;

/** The owner takes somebody out, or somebody leaves. Their Storybooks are signed out of this team with it. The owner can't go. */
create function public.drop_member(p_team uuid, p_by uuid, p_user uuid) returns boolean language plpgsql set search_path = '' as $$
begin
  delete from public.members m where m.team_id = p_team and m.user_id = p_user and m.role <> 'owner'
    and (p_by = p_user or exists (select from public.members o where o.team_id = p_team and o.user_id = p_by and o.role = 'owner'));
  return found;
end $$;

/* ---------- Links ---------- */

/** The one place that says whether a link is online: its team paid, or it is a free one whose days aren't over. */
create function public.online(p_paid_at timestamptz, p_free_until timestamptz) returns boolean language sql stable set search_path = '' as $$
  select coalesce(public.paid_until(p_paid_at) > now(), false) or coalesce(p_free_until > now(), false)
$$;

create or replace function public.list_shares(p_team uuid) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'project', s.project, 'name', s.name, 'slug', s.slug, 'screens', s.screens, 'bytes', s.bytes, 'views', s.views, 'createdAt', s.created_at, 'updatedAt', s.updated_at,
      'password', s.password_hash is not null, 'online', public.online(t.paid_at, s.free_until),
      'until', case when public.paid_until(t.paid_at) > now() or s.free_until is null then public.paid_until(t.paid_at) else s.free_until end,
      'version', s.version,
      'comments', (select count(*) from public.comments c where c.share_id = s.id and c.removed_at is null and c.done_at is null),
      'approvals', (select coalesce(jsonb_agg(jsonb_build_object('name', a.by_name, 'team', a.team, 'version', a.version, 'at', a.created_at) order by a.created_at desc), '[]')
        from (select * from public.approvals where share_id = s.id and taken_back_at is null order by created_at desc limit 20) a))
    order by s.updated_at desc, s.id), '[]')
  from public.shares s join public.teams t on t.id = s.team_id where s.team_id = p_team and s.file is not null
$$;

drop function public.create_share(text, uuid, uuid, text, text, text, text, text, int, int, text);
/** ok, password (the Team plan needs one), not_paid (a password without the plan), one_free, too_many (100 links), too_many_projects (10) or unfinished (10 uploads that never ended). */
create function public.create_share(p_id text, p_team uuid, p_user uuid, p_project text, p_name text, p_slug text, p_password_hash text, p_pass_key text, p_screens int, p_bytes int, p_file text)
returns text language plpgsql set search_path = '' as $$
declare v_paid boolean; v_all int; v_open int; v_others int;
begin
  -- The lock on the team keeps two calls at once from both taking the last place.
  select coalesce(public.paid_until(paid_at) > now(), false) into v_paid from public.teams where id = p_team for update;
  if v_paid and p_password_hash is null then return 'password'; end if;
  if not v_paid and p_password_hash is not null then return 'not_paid'; end if;
  -- One that never got its first copy doesn't keep the place.
  if not v_paid and exists (select from public.shares where team_id = p_team and free_until > now() and file is not null) then return 'one_free'; end if;
  select count(*), count(*) filter (where file is null), count(distinct project) filter (where project <> p_project) into v_all, v_open, v_others from public.shares where team_id = p_team;
  if v_all >= 100 then return 'too_many'; end if;
  if v_others >= 10 then return 'too_many_projects'; end if;
  if v_open >= 10 then return 'unfinished'; end if;
  insert into public.shares (id, team_id, created_by, project, name, slug, password_hash, pass_key, next_file, next_name, next_screens, next_bytes, next_at, free_until)
  values (p_id, p_team, p_user, p_project, p_name, p_slug, p_password_hash, p_pass_key, p_file, p_name, p_screens, p_bytes, now(), case when not coalesce(v_paid, false) then now() + interval '30 days' end);
  return 'ok';
end $$;

create or replace function public.start_update(p_id text, p_team uuid, p_name text, p_screens int, p_bytes int, p_file text) returns text language plpgsql set search_path = '' as $$
declare v public.shares; v_paid_at timestamptz;
begin
  select paid_at into v_paid_at from public.teams where id = p_team;
  select * into v from public.shares where id = p_id and team_id = p_team for update;
  if not found then return 'gone'; end if;
  if not public.online(v_paid_at, v.free_until) then return 'not_paid'; end if;
  if v.next_file is not null then insert into public.trash (file) values (v.next_file) on conflict do nothing; end if;
  update public.shares set next_file = p_file, next_name = p_name, next_screens = p_screens, next_bytes = p_bytes, next_at = now() where id = p_id;
  return 'ok';
end $$;

drop function public.finish_upload(text, uuid, text);
/**
 * Puts the new copy online as the next version, and gives its number. Null when another upload replaced this one, and -1 when a free team
 * finished another link meanwhile. Older copies stay for the history while their team has the plan: 20 for a link, and 500 MB for a team.
 * A team whose year is over can still make a free link. That leaves the copies of its other links alone, because paying again brings them back.
 */
create function public.finish_upload(p_id text, p_team uuid, p_file text, p_by text) returns int language plpgsql set search_path = '' as $$
declare v_n int; v_old text; v_free timestamptz; v_paid boolean;
begin
  select coalesce(public.paid_until(paid_at) > now(), false) into v_paid from public.teams where id = p_team for update;
  select version + 1, file, free_until into v_n, v_old, v_free from public.shares where id = p_id and team_id = p_team and next_file = p_file for update;
  if not found then return null; end if;
  if v_old is null and not v_paid and exists (select from public.shares where team_id = p_team and id <> p_id and free_until > now() and file is not null) then return -1; end if;
  insert into public.versions (share_id, n, file, name, screens, bytes, by_name) select id, v_n, next_file, next_name, next_screens, next_bytes, p_by from public.shares where id = p_id;
  update public.shares set file = next_file, name = next_name, screens = next_screens, bytes = next_bytes, updated_at = now(), version = v_n,
    -- Begun on the free plan and done after paying: it belongs to the plan. Or else a refund would leave more than one free link.
    free_until = case when v_old is null and v_paid then null else free_until end,
    next_file = null, next_name = null, next_screens = null, next_bytes = null, next_at = null
  where id = p_id;
  with kept as (
    select v.share_id, v.n, v.file, v.n = s.version as live, row_number() over (partition by v.share_id order by v.n desc) as place,
      sum(v.bytes) over (order by v.n = s.version desc, v.created_at desc, v.share_id, v.n rows unbounded preceding) as total
    from public.versions v join public.shares s on s.id = v.share_id where s.team_id = p_team and v.file is not null
  ), dropped as (
    update public.versions v set file = null from kept k where v.share_id = k.share_id and v.n = k.n and not k.live and ((not v_paid and k.share_id = p_id) or k.place > 20 or k.total > 500 * 1024 * 1024) returning k.file
  )
  insert into public.trash (file) select file from dropped on conflict do nothing;
  return v_n;
end $$;

/** ok, gone or not_paid: a password is part of the plan. */
drop function public.set_password(text, uuid, text, text);
create function public.set_password(p_id text, p_team uuid, p_password_hash text, p_pass_key text) returns text language plpgsql set search_path = '' as $$
begin
  if not exists (select from public.teams where id = p_team and public.paid_until(paid_at) > now()) then return 'not_paid'; end if;
  update public.shares set password_hash = p_password_hash, pass_key = p_pass_key where id = p_id and team_id = p_team;
  return case when found then 'ok' else 'gone' end;
end $$;

/** The files to remove, with those of older versions, or null when the team has no such link. */
create or replace function public.delete_share(p_id text, p_team uuid) returns jsonb language plpgsql set search_path = '' as $$
declare v jsonb;
begin
  select to_jsonb(array_remove(array[s.file, s.next_file] || array(select file from public.versions where share_id = s.id and file is not null and file is distinct from s.file), null)) into v
  from public.shares s where id = p_id and team_id = p_team for update;
  if v is null then return null; end if;
  delete from public.shares where id = p_id;
  return v;
end $$;

create or replace function public.open_share(p_id text) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('name', s.name, 'file', s.file, 'passwordHash', s.password_hash, 'passKey', s.pass_key, 'version', s.version, 'paid', coalesce(public.paid_until(t.paid_at) > now(), false))
  from public.shares s join public.teams t on t.id = s.team_id where s.id = p_id and s.file is not null and public.online(t.paid_at, s.free_until)
$$;

/* ---------- People who look at a link ---------- */

/** For a client, with a name only. False after 500 names on one link, null when the link is gone. */
create function public.add_guest(p_share text, p_hash text, p_name text) returns boolean language plpgsql set search_path = '' as $$
begin
  perform from public.shares where id = p_share for update;
  if not found then return null; end if;
  if (select count(*) from public.guests where share_id = p_share and user_id is null) >= 500 then return false; end if;
  insert into public.guests (hash, share_id, name) values (p_hash, p_share, p_name);
  return true;
end $$;

/** For a teammate. False when the team has no such link. */
create function public.add_teammate(p_share text, p_hash text, p_team uuid, p_user uuid) returns boolean language plpgsql set search_path = '' as $$
begin
  insert into public.guests (hash, share_id, name, team_id, user_id)
  select p_hash, s.id, m.name, m.team_id, m.user_id from public.shares s join public.members m on m.team_id = s.team_id and m.user_id = p_user where s.id = p_share and s.team_id = p_team and s.file is not null for key share;
  return found;
end $$;

/** A teammate's key works for 12 hours, a client's for as long as the link is there. By itself a client's opens nothing. */
create function public.find_guest(p_share text, p_hash text) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', id, 'name', name, 'team', user_id is not null) from public.guests
  where hash = p_hash and share_id = p_share and (user_id is null or created_at > now() - interval '12 hours')
$$;

/* ---------- Comments and approval ---------- */

-- Whatever writes here locks the link first. So the caps hold when many write at once, and nobody waits in a circle with somebody who removes the link.
-- `for key share` is for a teammate who is removed at that very moment: then there is nobody to write for, instead of an error.

/** A teammate gets a new key each time they come, and is still the same person. */
create function public.same_guest(p_a uuid, p_b uuid) returns boolean language sql stable set search_path = '' as $$
  select p_a = p_b or exists (select from public.guests a join public.guests b on a.user_id = b.user_id where a.id = p_a and b.id = p_b)
$$;

create function public.comment_json(c public.comments, p_guest uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('id', c.id, 'version', c.version, 'screen', c.screen, 'x', c.x, 'y', c.y, 'scroll', c.scroll, 'text', c.text, 'by', c.by_name, 'team', c.team, 'at', c.created_at,
    'mine', coalesce(public.same_guest(c.guest_id, p_guest), false),
    'done', case when c.done_at is not null then jsonb_build_object('by', c.done_by, 'at', c.done_at, 'agent', c.done_agent) end,
    'replies', (select coalesce(jsonb_agg(jsonb_build_object('text', r.text, 'by', r.by_name, 'team', r.team, 'agent', r.agent, 'mine', coalesce(public.same_guest(r.guest_id, p_guest), false), 'at', r.created_at) order by r.created_at, r.id), '[]') from public.replies r where r.comment_id = c.id)))
$$;

create function public.feedback(p_share text, p_guest uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'version', s.version, 'updatedAt', s.updated_at,
    'comments', (select coalesce(jsonb_agg(public.comment_json(c, p_guest) order by c.created_at, c.id), '[]') from public.comments c where c.share_id = s.id and c.removed_at is null),
    'removed', (select coalesce(jsonb_agg(c.id), '[]') from public.comments c where c.share_id = s.id and c.removed_at is not null),
    'approvals', (select coalesce(jsonb_agg(jsonb_build_object('name', a.by_name, 'team', a.team, 'version', a.version, 'at', a.created_at, 'mine', coalesce(public.same_guest(a.guest_id, p_guest), false)) order by a.created_at), '[]') from public.approvals a where a.share_id = s.id and a.taken_back_at is null))
  from public.shares s where s.id = p_share
$$;

/** ok, or full after 1000 comments on a link. */
create function public.add_comment(p_id text, p_share text, p_guest uuid, p_version int, p_screen text, p_x double precision, p_y double precision, p_scroll int, p_text text) returns text language plpgsql set search_path = '' as $$
begin
  perform from public.shares where id = p_share for update;
  if (select count(*) from public.comments where share_id = p_share) >= 1000 then return 'full'; end if;
  insert into public.comments (id, share_id, version, guest_id, by_name, team, screen, x, y, scroll, text)
  select p_id, s.id, least(greatest(p_version, 1), s.version), g.id, g.name, g.user_id is not null, p_screen, p_x, p_y, p_scroll, p_text from public.shares s join public.guests g on g.share_id = s.id and g.id = p_guest where s.id = p_share for key share of g;
  return case when found then 'ok' else 'gone' end;
end $$;

create function public.count_replies(p_share text) returns bigint language sql stable set search_path = '' as $$
  select count(*) from public.replies r join public.comments c on c.id = r.comment_id where c.share_id = p_share
$$;

/** ok, gone, or full after 100 answers to one comment or 2000 on a link. */
create function public.add_reply(p_share text, p_comment text, p_guest uuid, p_text text) returns text language plpgsql set search_path = '' as $$
begin
  perform from public.shares where id = p_share for update;
  if not exists (select from public.comments where id = p_comment and share_id = p_share and removed_at is null) then return 'gone'; end if;
  if (select count(*) from public.replies where comment_id = p_comment) >= 100 or public.count_replies(p_share) >= 2000 then return 'full'; end if;
  -- To the millisecond, because that is what a journey file keeps. Two in one are told apart by moving the second.
  insert into public.replies (comment_id, guest_id, by_name, team, text, created_at)
  select p_comment, g.id, g.name, g.user_id is not null, p_text,
    greatest(date_trunc('milliseconds', clock_timestamp()), (select max(created_at) + interval '1 millisecond' from public.replies where comment_id = p_comment and by_name = g.name))
  from public.guests g where g.id = p_guest and g.share_id = p_share for key share;
  return case when found then 'ok' else 'gone' end;
end $$;

/** Only whoever wrote it. */
create function public.remove_comment(p_share text, p_comment text, p_guest uuid) returns boolean language plpgsql set search_path = '' as $$
begin
  perform from public.shares where id = p_share for update;
  update public.comments c set removed_at = now(), text = '', by_name = '', done_by = null where c.id = p_comment and c.share_id = p_share and c.removed_at is null and public.same_guest(c.guest_id, p_guest);
  if not found then return false; end if;
  delete from public.replies where comment_id = p_comment;
  return true;
end $$;

create function public.turn_comment(p_share text, p_comment text, p_by text, p_done boolean) returns boolean language plpgsql set search_path = '' as $$
begin
  perform from public.shares where id = p_share for update;
  update public.comments set done_by = case when p_done then p_by end, done_at = case when p_done then date_trunc('milliseconds', now()) end, done_agent = false, turned_at = now()
  where id = p_comment and share_id = p_share and removed_at is null;
  return found;
end $$;

/**
 * What a Storybook of the team knows, laid over what is here. Answers are added once. Resolving counts when it is newer than what happened here,
 * so an old branch of a project can't undo anything. Then it gets everything back.
 */
create function public.sync_comments(p_share text, p_team uuid, p_comments jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare v_had bigint;
begin
  perform from public.shares where id = p_share and team_id = p_team for update;
  if not found then return null; end if;
  v_had := public.count_replies(p_share);
  insert into public.replies (comment_id, by_name, team, agent, text, created_at)
  select id, by_name, true, agent, text, at from (
    select c.id, r->>'by' as by_name, coalesce((r->>'agent')::boolean, false) as agent, r->>'text' as text, date_trunc('milliseconds', (r->>'at')::timestamptz) as at,
      (select count(*) from public.replies k where k.comment_id = c.id) + row_number() over (partition by c.id order by r->>'at') as place, row_number() over (order by r->>'at') as nth
    from jsonb_array_elements(p_comments) i join public.comments c on c.id = i->>'id' and c.share_id = p_share and c.removed_at is null, jsonb_array_elements(coalesce(i->'replies', '[]')) r
    where not exists (select from public.replies k where k.comment_id = c.id and k.by_name = r->>'by' and k.created_at = date_trunc('milliseconds', (r->>'at')::timestamptz))
  ) fresh where place <= 100 and nth <= 2000 - v_had
  on conflict do nothing;
  update public.comments c set done_by = i->'done'->>'by', done_at = date_trunc('milliseconds', (i->'done'->>'at')::timestamptz), done_agent = coalesce((i->'done'->>'agent')::boolean, false), turned_at = least((i->'done'->>'at')::timestamptz, now()),
    done_seen = (i->'done'->>'at')::timestamptz
  from jsonb_array_elements(p_comments) i
  where c.id = i->>'id' and c.share_id = p_share and c.removed_at is null and c.done_at is null and (i->'done'->>'at')::timestamptz > c.turned_at
    and (i->'done'->>'at')::timestamptz is distinct from c.done_seen;
  return public.feedback(p_share, null);
end $$;

/** ok, or changed when another version is online by now. Twice is once. An earlier approval of the same version that this person took back makes place. */
create function public.approve_share(p_share text, p_guest uuid, p_version int) returns text language plpgsql set search_path = '' as $$
begin
  -- Waits for an upload that finishes right now, so nobody approves what they didn't see.
  perform from public.shares where id = p_share and version = p_version for update;
  if not found then return 'changed'; end if;
  if exists (select from public.approvals where share_id = p_share and version = p_version and taken_back_at is null and public.same_guest(guest_id, p_guest)) then return 'ok'; end if;
  delete from public.approvals where share_id = p_share and version = p_version and public.same_guest(guest_id, p_guest);
  insert into public.approvals (share_id, version, guest_id, by_name, team) select p_share, p_version, g.id, g.name, g.user_id is not null from public.guests g where g.id = p_guest and g.share_id = p_share for key share on conflict do nothing;
  return 'ok';
end $$;

create function public.take_back(p_share text, p_guest uuid) returns boolean language plpgsql set search_path = '' as $$
begin
  perform from public.shares where id = p_share for update;
  update public.approvals a set taken_back_at = now() from public.shares s where s.id = p_share and a.share_id = s.id and a.version = s.version and a.taken_back_at is null and public.same_guest(a.guest_id, p_guest);
  return found;
end $$;

/* ---------- Versions ---------- */

create function public.list_versions(p_share text) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('n', v.n, 'name', v.name, 'screens', v.screens, 'by', v.by_name, 'at', v.created_at, 'kept', v.file is not null,
      'approvals', (select coalesce(jsonb_agg(jsonb_build_object('name', a.by_name, 'team', a.team, 'at', a.created_at, 'takenBackAt', a.taken_back_at) order by a.created_at), '[]') from public.approvals a where a.share_id = v.share_id and a.version = v.n)))
    order by v.n desc), '[]')
  from public.versions v where v.share_id = p_share
$$;

create function public.find_version(p_share text, p_n int) returns text language sql stable set search_path = '' as $$
  select file from public.versions where share_id = p_share and n = p_n
$$;

/* ---------- Cleaning up ---------- */

create or replace function public.clean_up() returns void language plpgsql set search_path = '' as $$
begin
  delete from public.connects where created_at <= now() - interval '10 minutes';
  delete from public.attempts where at < now() - interval '2 hours';
  delete from public.tokens where last_used_at <= now() - interval '90 days';
  delete from public.invites where created_at <= now() - interval '7 days';
  -- The key of a teammate is over after 12 hours. Who wrote something is needed for longer, to know it's theirs.
  delete from public.guests g where user_id is not null and created_at < now() - interval '12 hours'
    and not exists (select from public.comments where guest_id = g.id) and not exists (select from public.replies where guest_id = g.id) and not exists (select from public.approvals where guest_id = g.id);
  -- An upload address works for 2 hours, so after 3 nothing can still arrive.
  delete from public.shares where file is null and next_at < now() - interval '3 hours';
  with late as (
    select id, next_file from public.shares where next_at < now() - interval '3 hours' for update skip locked
  ), cleared as (
    update public.shares s set next_file = null, next_name = null, next_screens = null, next_bytes = null, next_at = null from late where s.id = late.id returning late.next_file
  )
  insert into public.trash (file) select next_file from cleared on conflict do nothing;
  -- Paying within 30 days brings the links back. The lock makes a payment that comes in right now wait, or be seen.
  with over as (
    select id, paid_at from public.teams t where exists (select from public.shares s where s.team_id = t.id and greatest(public.paid_until(t.paid_at), s.free_until) < now() - interval '30 days') for update skip locked
  )
  delete from public.shares s using over where s.team_id = over.id and greatest(public.paid_until(over.paid_at), s.free_until) < now() - interval '30 days';
  -- Somebody who deletes their account takes their team along, unless others are in it. Then the one who is in it longest looks after it.
  delete from public.teams t where created_at < now() - interval '1 hour' and not exists (select from public.members m where m.team_id = t.id);
  update public.members m set role = 'owner' from (
    select distinct on (team_id) team_id, user_id from public.members a where not exists (select from public.members o where o.team_id = a.team_id and o.role = 'owner') order by team_id, created_at, user_id
  ) heir where m.team_id = heir.team_id and m.user_id = heir.user_id;
end $$;

/* ---------- Rights ---------- */

revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
