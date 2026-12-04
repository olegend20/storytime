# StoryTime — working agreements

Read `storytime-plan/IMPLEMENTATION_PLAN.md` before changing anything. On conflicts:
`GUARDRAILS.md` wins on safety, `IMPLEMENTATION_PLAN.md` wins on everything else.

## Non-negotiable

1. **Every model call goes through `lib/ai/callModel()`** (or `streamModel()`). No direct
   `@anthropic-ai/sdk` calls anywhere else. The wrapper owns logging, cost, retries,
   prompt caching and fixtures — bypassing it makes cost per story unknowable.
2. **Model IDs and prices are config** (`config/models.json`, `config/pricing.json`),
   never literals in source. Before editing either, re-fetch
   <https://platform.claude.com/docs/en/models/overview> and
   <https://platform.claude.com/docs/en/about-claude/pricing> and cite the fetch date.
   Never edit a price from memory.
3. **Tests replay fixtures by default.** Live calls need `LIVE_API=1`. Record with
   `LIVE_API=1 RECORD_FIXTURES=1 pnpm test`. Never commit an API key.
4. **A feature is done only when every VT in its section passes in CI.**
5. **Prompts live in `prompts/*.md` with a version header.** Changing
   `prompts/master.*.md`, `prompts/judge.*.md` or the guardrail classifier prompt requires
   re-running the affected eval and putting the before/after in the PR description.
6. **Guardrail regressions block merge** (`GUARDRAILS.md` §6 pass criteria).
7. **Children's data is minimal**: first name, age, likes, notes, reading level, and - only
   with the parent's agreement - the things they use from a closed list (issue #155: a
   wheelchair, glasses..., never a diagnosis). Never add a birthdate, surname, photo or
   location field. RLS on every family-scoped table.
8. **Never put a previous story's text into a generation prompt.** Series memory is the
   ≤800-token Story Bible plus the shared Fact Pack. If you find yourself reaching for
   story history, stop — that is the exact cost problem this design exists to prevent.

## Stop and ask the owner

Do not guess on: storing more about a child; loosening any guardrail rule or pass
criterion; changing the daily limit, budget cap or default length; **picking the writing
model**; spending more than ~$20 of API budget in one eval or bake-off run (estimate from
`config/pricing.json` first and report the number); or a live API failure that suggests the
configured model IDs or prices are wrong.

## `lib/schemas/` is a contract

It is shared by every lane. Do not change a schema without the lead's sign-off — other
lanes are building against it. If you need a shape that isn't there, ask.

## Commands

```
pnpm dev              # local dev server
pnpm test             # unit + int, fixture mode (excludes test/blocked)
pnpm test:blocked     # tests waiting on an external dependency
pnpm test:e2e         # Playwright, mock backend
pnpm test:e2e:real    # Playwright, real app + Supabase, model calls disabled
pnpm test:guardrails  # red-team corpus
pnpm test:schema      # DB introspection (needs `supabase start`)
pnpm eval             # F13 golden set — LIVE, costs money
pnpm bakeoff          # F14 model bake-off — LIVE, costs real money
```

## Building a feature

`main` is protected on GitHub: pull requests only, CI must pass. Every feature follows the
`/feature` skill (`.claude/skills/feature/SKILL.md`): issue with acceptance tests first, a
branch in its own worktree, all gates green locally, the PR template filled with evidence,
`/code-review` run, then the PR is reviewed by the reviewer agent (`.github/workflows/pr-review.yml`,
standard in `.github/pr-review-standard.md`) and merges itself when approved and CI is
green. A PR touching an owner-only path (`scripts/pr-decide.ts`, `OWNER_ONLY_PATHS`) or one
the reviewer escalates waits for the `owner-approved` label. **The owner is not a developer and
has delegated that review (2026-12-02, issue #141): run `/approve-prs`**, which has the
independent owner-approver agent (`.claude/agents/owner-approver.md`) decide and add the label on
the owner's behalf, and asks the owner only plain yes/no questions. Never add the label any other
way, and never approve changes to how approval works without the owner's yes. Never commit to
`main`; never mark a feature done before its tests pass in CI.

## Conventions

- Reason codes in the quality gate and guardrails are **stable enums**
  (`lib/schemas/quality.ts`, `guardrail.ts`). Tests assert on codes, not prose, so
  messages can be reworded without breaking the suite.
- Parent-facing refusal copy lives in `config/guardrails/messages.json`. Never echo the
  triggering text back, and never reveal which layer fired.
- Cost-relevant numbers come from SQL views (`v_*`), never from application memory (F12).


<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
