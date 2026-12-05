-- "Did they enjoy it?" (issue #165): one optional, changeable answer per story.
--
-- A table of its own rather than a column on `stories`: stories are written only by the
-- generation pipeline (security hardening, 2026-09-29, revoked UPDATE from signed-in users),
-- and a column there would mean handing that grant back. Here a family can write exactly one
-- small enum per story and nothing else. No child data (rule 7 untouched).

create table story_reactions (
  story_id uuid primary key references stories (id) on delete cascade,
  family_id uuid not null references families (id) on delete cascade,
  reaction text not null check (reaction in ('loved', 'fine', 'not_for_us')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index story_reactions_family_idx on story_reactions (family_id);

create trigger story_reactions_set_updated_at before update on story_reactions
  for each row execute function set_updated_at();

alter table story_reactions enable row level security;

-- A family reads and writes reactions only on its OWN stories: the row's family must be one
-- the caller owns, and the story must belong to that same family. Another family's story id
-- fails the check, like everywhere else.
create policy story_reactions_select on story_reactions for select
  using (family_id in (select owned_family_ids()));
create policy story_reactions_insert on story_reactions for insert
  with check (
    family_id in (select owned_family_ids())
    and exists (
      select 1 from stories s
      where s.id = story_id and s.family_id = story_reactions.family_id
        -- only a story the family can read (the library's statuses) can be answered for
        and s.status in ('ready', 'flagged')
    )
  );
create policy story_reactions_update on story_reactions for update
  using (family_id in (select owned_family_ids()))
  with check (
    family_id in (select owned_family_ids())
    and exists (
      select 1 from stories s
      where s.id = story_id and s.family_id = story_reactions.family_id
        -- only a story the family can read (the library's statuses) can be answered for
        and s.status in ('ready', 'flagged')
    )
  );

revoke all on story_reactions from anon;
revoke all on story_reactions from authenticated;
grant select, insert, update on story_reactions to authenticated;
