-- Founder prices (issue #136). The first 50 families pay $4 / $8 instead of $5 / $10, for as
-- long as they stay subscribed; a founder who cancels keeps the price if back within 60 days.
--
-- One row per family that has ever held a seat. A seat counts towards the 50 while
-- `forfeited_at` is null. A forfeited row stays, so that family cannot take a seat again.
-- Holds nothing about a child (rule 7). RLS: a family reads its own row, writes none.

create table founder_seats (
  family_id     uuid primary key references families (id) on delete cascade,
  claimed_at    timestamptz not null default now(),
  -- 'switch_on': had an account when billing switched on. 'checkout': took a free seat when
  -- it first started a checkout; given back if that checkout expires unpaid.
  source        text not null default 'checkout' check (source in ('switch_on', 'checkout')),
  -- Set when the family's subscription ends; cleared when it is live again.
  lapsed_at     timestamptz,
  -- Set when a lapse ran past the return window: the price is gone and the seat is free.
  forfeited_at  timestamptz,
  check (forfeited_at is null or lapsed_at is not null)
);

alter table founder_seats enable row level security;

create policy founder_seats_select on founder_seats for select
  using (family_id in (select owned_family_ids()));

revoke all on founder_seats from anon;
revoke insert, update, delete, truncate, trigger, references on founder_seats from authenticated;

-- ============================================================ is this family a founder?
--
-- Returns true when the family holds a seat (claiming one if p_claim and fewer than
-- p_seats are held), false otherwise. A seat whose lapse is older than p_return_days is
-- forfeited here, at the moment it would have been used.
--
-- The advisory lock makes the count and the insert one step: 50 seats, never 51, however
-- many checkouts start at the same moment.
create or replace function founder_seat(
  p_family_id   uuid,
  p_claim       boolean,
  p_seats       int,
  p_return_days int,
  p_source      text default 'checkout'
)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_row founder_seats%rowtype;
  v_held int;
begin
  perform pg_advisory_xact_lock(hashtextextended('founder_seats', 0));

  select * into v_row from founder_seats where family_id = p_family_id;
  if found then
    if v_row.forfeited_at is not null then
      return false;
    end if;
    if v_row.lapsed_at is not null and v_row.lapsed_at < now() - make_interval(days => p_return_days) then
      update founder_seats set forfeited_at = now() where family_id = p_family_id;
      return false;
    end if;
    return true;
  end if;

  if not p_claim then
    return false;
  end if;

  select count(*) into v_held from founder_seats where forfeited_at is null;
  if v_held >= p_seats then
    return false;
  end if;

  insert into founder_seats (family_id, source) values (p_family_id, p_source);
  return true;
end;
$$;

comment on function founder_seat is
  'Issue #136: whether a family pays the founder price, claiming a seat when asked and one is free. Service role only.';

revoke all on function founder_seat(uuid, boolean, int, int, text) from public;
revoke all on function founder_seat(uuid, boolean, int, int, text) from anon, authenticated;
grant execute on function founder_seat(uuid, boolean, int, int, text) to service_role;
