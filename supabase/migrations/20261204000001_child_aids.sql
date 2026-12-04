-- Issue #155 (owner's decisions, 2026-12-04): the things a child uses (a wheelchair, hearing
-- aids, glasses...), so their stories fit them. The aid only - never a diagnosis or the
-- reason. Optional, empty by default; removed with the child or the family (no new table,
-- so the existing on-delete cascade and row-level security cover it).
--
-- `aids` holds keys from config/child-aids.json (the CHILD_AID_KEYS list in
-- lib/schemas/child.ts); the check below is the same closed list, so a key cannot be stored
-- that the app does not know. `aid_other` is one short thing the parent typed.
-- `aids_consent_at` records when the parent ticked "I agree to store this" (cleared with the
-- aids). Existing rows get no aids and no consent.

alter table children
  add column aids text[] not null default '{}'
    check (
      cardinality(aids) <= 4
      and aids <@ array[
        'wheelchair', 'walker', 'crutches', 'leg_braces', 'prosthetic_leg', 'prosthetic_arm',
        'glasses', 'eye_patch', 'hearing_aids', 'cochlear_implant', 'white_cane', 'guide_dog',
        'talker'
      ]::text[]
    ),
  add column aid_other text check (char_length(aid_other) between 1 and 40),
  add column aids_consent_at timestamptz,
  add constraint children_aids_need_consent check (
    (cardinality(aids) = 0 and aid_other is null) or aids_consent_at is not null
  );

comment on column children.aids is
  'Issue #155: things the child uses, keys from config/child-aids.json. The aid only, never a diagnosis.';
comment on column children.aid_other is
  'Issue #155: one short thing the child uses that is not on the list, as the parent typed it.';
comment on column children.aids_consent_at is
  'Issue #155: when the parent agreed to store aids. Required while any aid is stored.';
