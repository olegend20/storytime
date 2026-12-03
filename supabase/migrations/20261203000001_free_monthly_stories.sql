-- Issue #152 (owner's decision, 2026-12-03): the free tier is 3 stories every calendar month,
-- not 3 once. A family with no paid plan is granted the month's three when its balance is
-- read (lib/limits/free-monthly.ts: reason 'free_monthly', source_ref
-- 'free:<family>:<YYYY-MM>', expiring when the month ends in the family's time zone), so
-- nothing has to run on the first of the month.

-- The new reason.
alter table story_credit_grants drop constraint if exists story_credit_grants_reason_check;
alter table story_credit_grants
  add constraint story_credit_grants_reason_check
  check (reason in ('trial', 'subscription', 'top_up', 'adjustment', 'free_monthly'));

-- New families no longer get the one-time three: the month's free stories replace them.
drop trigger if exists families_grant_trial_story_credits on families;
drop function if exists grant_trial_story_credits();

-- The one-time grants nobody has touched are removed, so a family is not given three free
-- stories twice in its first month. Balances have never been on in production (billing and
-- STORY_CREDITS_ENABLED are off), so in production that is every trial grant. A trial grant
-- with a story taken from it is kept: those stories were given and partly used.
delete from story_credit_grants
 where reason = 'trial'
   and remaining = amount;
