-- The Team plan by the month. See "Paying" in docs/hosted-links.md. Before this, one payment was a year, and nobody had paid yet.

-- A subscription at Polar. Its webhook tells how it stands.
create table public.subscriptions (
  id text primary key,
  team_id uuid not null references public.teams (id) on delete cascade,
  -- False once it is cancelled. It still runs until the paid month ends.
  renews boolean not null default true,
  -- The last payment failed, and Polar tries again.
  late boolean not null default false,
  ended_at timestamptz,
  -- When Polar last changed it. What is older than this is old news.
  changed_at timestamptz not null default '-infinity'
);
create index subscriptions_team on public.subscriptions (team_id);
alter table public.subscriptions enable row level security;

-- Each order pays for one month. This fails when there is an order from before, and that is right: somebody has to look at it then.
alter table public.payments
  add column subscription_id text not null references public.subscriptions (id) on delete cascade,
  add column until timestamptz not null;
create index payments_subscription on public.payments (subscription_id);

comment on column public.teams.paid_at is
  'Until when the team has the plan. The name is from when a payment was a year that starts here. Read it through paid_until. Only count_time sets it. Empty means never paid.';
create or replace function public.paid_until(p_paid_at timestamptz) returns timestamptz language sql immutable set search_path = '' as $$ select p_paid_at $$;

/**
 * Works out until when a team has the plan. The caller holds the lock on the team.
 * A month that will be renewed gets 7 days more, because Polar takes the next payment a little later, and a card can fail. A cancelled one ends with its month.
 * With the money back, the plan ends at that moment, so that clean_up still waits its 30 days.
 */
create function public.count_time(p_team uuid) returns void language sql set search_path = '' as $$
  update public.teams set paid_at = (
    select max(case
      when back is not null then greatest(paid, back)
      when s.ended_at is not null then least(paid + interval '7 days', s.ended_at)
      when s.renews then paid + interval '7 days'
      else paid end)
    from public.subscriptions s
    cross join lateral (select max(until) as paid from public.payments where subscription_id = s.id and refunded_at is null) p
    -- Only a refund of the last month ends anything.
    cross join lateral (select max(least(refunded_at, until)) as back from public.payments where subscription_id = s.id and refunded_at is not null and (paid is null or until > paid)) r
    where s.team_id = p_team
  ) where id = p_team
$$;

drop function public.mark_paid(uuid, text, timestamptz);
drop function public.count_years(uuid);

/** The team of a subscription, locked. Null when there is none. A renewal is told apart by its subscription, also if it doesn't name the team. */
create function public.lock_payer(p_team uuid, p_subscription text) returns uuid language plpgsql set search_path = '' as $$
declare v_team uuid;
begin
  select team_id into v_team from public.subscriptions where id = p_subscription;
  if v_team <> p_team then raise exception 'This subscription belongs to another team'; end if;
  select id into v_team from public.teams where id = coalesce(v_team, p_team) for no key update;
  return v_team;
end $$;

/** For the webhook. True when the order is new. The same order again changes nothing. Null when the team is gone, or not known. */
create function public.mark_paid(p_team uuid, p_order text, p_subscription text, p_paid_at timestamptz, p_until timestamptz) returns boolean language plpgsql set search_path = '' as $$
declare v_team uuid := public.lock_payer(p_team, p_subscription);
begin
  if v_team is null then return null; end if;
  insert into public.subscriptions (id, team_id) values (p_subscription, v_team) on conflict do nothing;
  insert into public.payments (polar_order_id, team_id, subscription_id, paid_at, until) values (p_order, v_team, p_subscription, least(p_paid_at, now()), p_until) on conflict do nothing;
  if not found then
    if not exists (select from public.payments where polar_order_id = p_order and team_id = v_team) then raise exception 'This order belongs to another team'; end if;
    return false;
  end if;
  perform public.count_time(v_team);
  return true;
end $$;

/** For the webhook, when a subscription changes. False when something newer is known. Null when the team is gone, or not known. */
create function public.save_subscription(p_team uuid, p_id text, p_renews boolean, p_late boolean, p_ended_at timestamptz, p_changed_at timestamptz) returns boolean language plpgsql set search_path = '' as $$
declare v_team uuid := public.lock_payer(p_team, p_id);
begin
  if v_team is null then return null; end if;
  insert into public.subscriptions as s (id, team_id, renews, late, ended_at, changed_at) values (p_id, v_team, p_renews, p_late, p_ended_at, p_changed_at)
  on conflict (id) do update set renews = excluded.renews, late = excluded.late, ended_at = excluded.ended_at, changed_at = excluded.changed_at where s.changed_at <= excluded.changed_at;
  if not found then return false; end if;
  perform public.count_time(v_team);
  return true;
end $$;

create or replace function public.refund_order(p_order text, p_refunded_at timestamptz) returns boolean language plpgsql set search_path = '' as $$
declare v_team uuid;
begin
  select team_id into v_team from public.payments where polar_order_id = p_order;
  if v_team is null then return null; end if;
  perform from public.teams where id = v_team for no key update;
  update public.payments set refunded_at = least(p_refunded_at, now()) where polar_order_id = p_order and refunded_at is null;
  if not found then return false; end if;
  perform public.count_time(v_team);
  return true;
end $$;

/**
 * `plan` is the subscription that runs, or null. One that Polar never said is over counts for 30 days after its month, which is longer than Polar
 * tries a card, so that a lost message keeps nobody from buying.
 */
create or replace function public.account_json(p_team uuid, p_user uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('user', m.user_id, 'name', m.name, 'team', t.id, 'teamName', t.name, 'role', m.role, 'paid', coalesce(public.paid_until(t.paid_at) > now(), false), 'until', public.paid_until(t.paid_at),
    'plan', (select jsonb_build_object('next', max(p.until), 'renews', s.renews, 'late', s.late)
      from public.subscriptions s join public.payments p on p.subscription_id = s.id
      where s.team_id = t.id and s.ended_at is null group by s.id having max(p.until) > now() - interval '30 days' order by max(p.until) desc limit 1))
  from public.members m join public.teams t on t.id = m.team_id where m.team_id = p_team and m.user_id = p_user
$$;

revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;
