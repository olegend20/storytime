-- Billing (issue #135). A family's Stripe customer and subscription, and taking back stories
-- when a payment is refunded or disputed.
--
-- Nothing here is read unless BILLING_ENABLED=true. Holds nothing about a child (CLAUDE.md
-- rule 7): Stripe is given the parent's email and nothing else.
--
-- One row per family. The webhook writes it with the service role, always from a fresh read
-- of the subscription at Stripe, so events arriving out of order cannot leave a stale state.

create table billing_accounts (
  family_id            uuid primary key references families (id) on delete cascade,
  stripe_customer_id   text not null unique check (stripe_customer_id like 'cus_%'),
  subscription_id      text unique check (subscription_id like 'sub_%'),
  -- Stripe's own subscription status, copied as is: active, trialing, past_due, unpaid,
  -- canceled, incomplete, incomplete_expired, paused. Null = never subscribed.
  subscription_status  text check (char_length(subscription_status) <= 40),
  -- The plan's key in config/billing.json (e.g. 'monthly_12'), or null when unknown.
  plan                 text check (char_length(plan) <= 40),
  current_period_end   timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

alter table billing_accounts enable row level security;

create policy billing_accounts_select on billing_accounts for select
  using (family_id in (select owned_family_ids()));

revoke all on billing_accounts from anon;
revoke insert, update, delete, truncate, trigger, references on billing_accounts from authenticated;

-- ============================================================ take back a grant
--
-- A refunded or disputed payment takes back what is LEFT of the stories it bought. Stories
-- already made stay made: `remaining` goes to 0, `amount` is kept as the record of the grant.
-- Returns how many stories were taken back (0 when the grant is unknown or already empty).
create or replace function revoke_story_credits(p_source_ref text)
returns int
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_family uuid;
  v_taken  int;
begin
  select family_id into v_family from story_credit_grants where source_ref = p_source_ref;
  if v_family is null then
    return 0;
  end if;
  -- The same lock as consume_story_credit, so a story being saved at this moment cannot
  -- take from the grant between the read and the update.
  perform pg_advisory_xact_lock(hashtextextended('story_credits:' || v_family::text, 0));

  select remaining into v_taken from story_credit_grants where source_ref = p_source_ref for update;
  update story_credit_grants set remaining = 0 where source_ref = p_source_ref;
  return coalesce(v_taken, 0);
end;
$$;

comment on function revoke_story_credits is
  'Issue #135: a refund or dispute takes back what is left of a grant. Service role only.';

revoke all on function revoke_story_credits(text) from public;
revoke all on function revoke_story_credits(text) from anon, authenticated;
grant execute on function revoke_story_credits(text) to service_role;
