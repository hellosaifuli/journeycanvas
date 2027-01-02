-- Paying early and refunds. See "Paying" in docs/hosted-links.md.

-- Only refund_order sets it. The row stays, so that hearing about the order again can't bring the year back.
alter table public.payments add column refunded_at timestamptz;

comment on column public.teams.paid_at is
  'When the last paid year starts. Later than now for a team that paid early, so only compare paid_until(paid_at) with now(). Only count_years sets it. Empty means never paid.';

/**
 * Works out a team's time from its orders. Each one gives a year that starts when it was paid, or when the year before it ends, whichever is later.
 * A refund takes its year out. With no time left, the end is the moment of the refund, so the links go offline now and clean_up still waits its 30 days.
 * The caller holds the lock on the team.
 */
create function public.count_years(p_team uuid) returns void language plpgsql set search_path = '' as $$
declare v record; v_start timestamptz; v_refund timestamptz;
begin
  for v in select paid_at from public.payments where team_id = p_team and refunded_at is null order by paid_at, polar_order_id loop
    -- greatest skips an empty value.
    v_start := greatest(v.paid_at, public.paid_until(v_start));
  end loop;
  select max(refunded_at) into v_refund from public.payments where team_id = p_team;
  if v_refund is not null and (v_start is null or public.paid_until(v_start) < v_refund) then v_start := v_refund - interval '1 year'; end if;
  update public.teams set paid_at = v_start where id = p_team;
end $$;

/**
 * For the webhook. True when the order is new. The same order again changes nothing. Null when the team is gone, for example because its owner
 * deleted their account. It throws for an order that belongs to another team.
 */
create or replace function public.mark_paid(p_team uuid, p_order text, p_paid_at timestamptz) returns boolean language plpgsql set search_path = '' as $$
begin
  -- Two orders at once wait for each other here, so neither counts without the other.
  perform from public.teams where id = p_team for no key update;
  if not found then return null; end if;
  -- A clock that runs ahead can't give more than a year.
  insert into public.payments (polar_order_id, team_id, paid_at) values (p_order, p_team, least(p_paid_at, now())) on conflict do nothing;
  if not found then
    if not exists (select from public.payments where polar_order_id = p_order and team_id = p_team) then raise exception 'This order belongs to another team'; end if;
    return false;
  end if;
  perform public.count_years(p_team);
  return true;
end $$;

/** For the webhook, when an order is paid back in full or a dispute about it is lost. True the first time, false after that, null for an order that isn't here. */
create function public.refund_order(p_order text, p_refunded_at timestamptz) returns boolean language plpgsql set search_path = '' as $$
declare v_team uuid;
begin
  select team_id into v_team from public.payments where polar_order_id = p_order;
  if v_team is null then return null; end if;
  perform from public.teams where id = v_team for no key update;
  update public.payments set refunded_at = least(p_refunded_at, now()) where polar_order_id = p_order and refunded_at is null;
  if not found then return false; end if;
  perform public.count_years(v_team);
  return true;
end $$;

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
