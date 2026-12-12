# Progress

Feature status against `storytime-plan/IMPLEMENTATION_PLAN.md` §6. VT counts are the
verification tests named in each feature's section (plus `GUARDRAILS.md` §7 and
`JUDGE_AGENT.md` §7 where those sections delegate).

**A feature is done only when every VT in its section passes in CI.** No exceptions.

| F | Feature | VTs | Passing | Status | Lane |
|---|---|---|---|---|---|
| F1 | Project scaffold and infrastructure | 3 | 3 | ✅ **done** — env, migrations + introspection, CI all green | 0 lead |
| F2 | Authentication and family account | 4 | 4 | ✅ **done** — magic link + family + settings + account deletion, all 4 VTs green | 1 |
| F3 | Children profiles | 3 | 3 | ✅ **done** — CRUD, 8-child ceiling, client+server validation | 1 |
| F4 | Series and Story Bible service | 6 | 4 | 🟡 4/6 green; VT4 blocked on an API key, VT6 is lane 5's eval | 2 |
| F5 | Topic normalization and Fact Packs | 6 | 3 | 🟡 3/6 green; **8 real packs built live** (all under 2,000 tok); VT fixtures not yet recorded | 2 |
| F6 | Story generation pipeline | 7 | 5 | 🟡 5/7 green; cache-read VT blocked on an API key, e2e is lane 4's | 2 |
| F7 | Quality gate | 5 | 5 | ✅ **done** — all 5 VTs green, references pass the gate | 2 |
| F8 | Quotas and cost logging | 6 | 6 | ✅ **done** — quota, tz boundary, cost, freshness, budget cap, failure logging | 3 |
| F9 | Story library and reader | 4 | 4 | ✅ **done** — e2e (mock + real), 375px, scroll memory, int delete; real `/api/stories` routes built 2026-09-28 | 4 |
| F10 | New-story flow (UI) | 5 | 5 | ✅ **done** — all 5 e2e VTs incl. axe a11y; real-mode flow rehearsed in `test:e2e:real` | 4 |
| F11 | Safety, privacy and content policy | 5 | 5 | ✅ **done** — must-refuse VT now runs through the production route wiring | 1 + 4 + 6 |
| F12 | Admin dashboard | 3 | 3 | ✅ **done** — owner gate 404s, view arithmetic, 80% hit rate | 3 |
| F13 | Quality evaluation harness | 3 | 2 | ⏸ calibration 6/6; live adapter built. **Owner: no further eval spend** | 5 |
| F14 | Model bake-off | 6 | 5 | ⏸ **Owner: not running** ($37.71). Writing model to be chosen by reading stories | 5 |
| F15 | Guardrails | 10 | 10 | ✅ VTs green (fixture mode). Route wiring, event audit and 24h purge schedule were missing until 2026-09-28. Launch still needs a live corpus run within 7 days | 6 |

Legend: ⬜ not started · 🟡 in progress · 🔴 blocked · ✅ done

> **"Done" here means the full local gate run** (lint, typecheck, unit+int, guardrails, schema,
> e2e mock + real). The repo has no git remote, so the GitHub Actions CI in `.github/` has never
> actually run. The first push should be treated as the first real CI run.

---

## Session log

### 2026-12-12 — the homework post shows the owner's original photo (issue #196, DECISIONS #313)

The blog post's picture is back to the owner's unedited photo, with the handwritten test date; the version with the date painted out looked AI-made to him. Alt text says the date is there. Post text unchanged (still names no child). No new tests: VT-B5 already checks the image file exists and has alt text.

### 2026-12-08 — a blog, starting with homework that became a bedtime story (issue #196, DECISIONS #312-313)

`/blog` lists posts and `/blog/<slug>` shows one; the top menu of the public pages links to it. First post: the owner's photo of a science review sheet, two excerpts from the story it became, which sheet idea each scene taught, and six things it shows about The Last Ten. 3 unit tests (VT-B5, VT-B6) and 4 e2e (VT-B1..B4). The post renders per request so its button follows the waitlist switch.

### 2026-12-06 — two first payments at the same instant grant one month (issue #144, DECISIONS #308)

Two Checkout tabs paid together could both be granted. `storeSubscription` (lib/billing/accounts.ts) now writes a subscription only if the family's row is as the handler read it; the loser re-reads, and is refunded and cancelled by the path that was already there. No migration. 3 int tests (VT-D1 twice, VT-D2); the held-write test fails on the old code with two grants. Billing is still off in production.

### 2026-12-06 — Santa beside a film character is never said to be real or not (issue #183, DECISIONS #304)

Classifier v7: a figure of tradition beside a film or book character still sets the flag. Live: flag set 15/15 (v6: 0/9), character and notice kept 15/15, other topics unchanged 24/24. Two stories written ("Santa and Bluey", "the Easter Bunny and Peppa Pig"): both pass, figure and character both in the story, no realness line. Corpus re-recorded: refuse recall 156/156, allow false-refusal 1/108, care agreement 94.3%, figure-beside-character 4/4. Live spend about $1.

### 2026-12-06 — a character asked for beside Santa keeps its notice (issue #182, DECISIONS #303)

The reviewer agent's finding on #180, raised after it merged: with the figure flag set, any listed name not on the known-character list was dropped ("Santa and the Grinch" would lose the borrowed-character notice). The flag now only drops the figure itself; VT-TF14. Not seen live (24 calls, 8 mixed topics). **Known, not fixed (issue #183):** beside a film character the classifier does not set the flag, so "Santa and Bluey" gets no never-say-real rules; needs a classifier prompt change.

### 2026-12-05 — figures of tradition are never said to be real or not (issue #178, DECISIONS #299-301)

A live Santa story told the children his journey was "pretend". The mermaid rule (#236) only reached the writer for twelve listed words. Now the classifier (v6) flags a creature or figure of tradition from any culture itself (`tradition_figure`), code attaches the fixed rules from the flag, the normaliser (v5) keys the real subject, and the fact pack (factpack v5, knowledge v2) stays silent on realness. Measured live: 17 figures get the rules 51/51 (before 0/51), 8 plain topics do not 24/24; 26 stories written, no realness line in any; figure named in 8/8 after the notes were tightened. Corpus re-recorded: refuse recall 155/155, allow false-refusal 1/106, care agreement 92.7%, make-believe agreement 22/22. **Known, not fixed:** one Loch Ness story was discarded under rule 10 for a line where the child waves at a turtle and does NOT touch it (a reviewer false positive on any nature story); two stories flagged for ordinary writing reasons. Live spend about $9.

### 2026-12-05 — stories about well-known living people (issue #176, DECISIONS #292-295)

Owner's report: MrBeast topics refused on 2026-12-04. Four causes found by running one story end to end, each fixed and measured: the topic check called an online creator a private person (classifier v5); the fact-pack review did not know today's date (review v3); fast-changing numbers contradicted each other (factpack v4); one over-long review reason rejected a pack (code). End to end after: "Mr Beast" for children of 4 and 7 writes and passes. Corpus re-recorded: refuse recall 151/151, allow false-refusal 2/103, care agreement 94.3% (after adding five cases from PR #173, which this replaces). Five more full stories (Blippi, Messi, Taylor Swift, Mark Rober) wrote and passed. **Later the same day, run through the normaliser as production does (DECISIONS #296-298):** the normaliser keyed "Mr Beast" as `youtube-content-creators` (fixed, normalize v4); the final safety check discarded a finished story under rule 6 (fixed: rule 6 widened by the owner, output-review v5, the approved topic is sent to the reviewer); the fact review rejected 2 researched packs in 10 on its own errors (fixed in review v3). Ten stories end to end afterwards: 0 fact-pack rejections, 0 discarded, 7 pass, 2 flagged for ordinary writing reasons, and bare "Ms Rachel" refused by the topic check (reads as a teacher; "Ms Rachel from YouTube" is allowed). Live spend about $40. **Known, not fixed:** the first draft of that story was flagged under rule 6 (real people) by the output review and repaired in place; "the Great Fire of London" at 6 is refused about two times in three on v4 and v5 alike.

### 2026-12-04 — one name for parents: "The Last Ten" (issue #161, DECISIONS #286)

Owner's decision (UX spike 2, kept): every page, tab, home-screen icon, email and message a parent sees says "The Last Ten", the name on the ads and lastten.org. The header byline is "Stories for curious children". Code names, admin pages and prompts are unchanged. VT-NAME1-3 (unit + e2e).

### 2026-12-04 — a story never names the app (issue #174, DECISIONS #291)

Owner's decision: stories may not say "the Last Ten app", as they already may not say "the storytime app". Added to blocklist rule 12 and, whole-word, to the quality gate's meta check. VT-NB1 to NB3 cover the ban and that "the last ten apples" and "the last ten minutes" still pass.

### 2026-12-04 — "Did they enjoy it?" at the end of a story (issue #165, DECISIONS #290)

Owner's decision (UX spike 4, kept): one optional, changeable answer per story, stored in `story_reactions` (migration `20261204000101`, RLS). **Owner's step: apply the migration to production** (DEPLOY.md). Until then the question is not shown. VT-RX1-7 (e2e mock + real, int).

### 2026-12-04 — the creator says which series tonight continues (issue #163, DECISIONS #288)

Owner's decision (UX spike 3, kept): a quiet line under "Tonight's heroes" says "Story 3 in Milo & Juno's adventures · last time: <title>" or "Tonight starts Maya's series". New `GET /api/series`, no migration, no story text read. VT-SL1-6 (unit, e2e mock + real).

### 2026-12-04 — remembered feelings, tappable Story options, Calm & sleepy to start (issue #164, DECISIONS #289)

Owner's decision (UX spike 5, kept): the creator remembers the feelings like the length; Story options reads as a control; new families start on Calm & sleepy (default length unchanged). VT-FE1-5 (unit + e2e).

### 2026-12-04 — after adding a child, one clear way on (issue #162, DECISIONS #287)

Owner's decision (UX spike 1, kept): adding a child shows "Make tonight's story with <name>", which opens tonight's story with just that child chosen. The back link says "Tonight's book". VT-AC1-4 (e2e + unit).

### 2026-12-04 — a clearer homepage and waitlist page (issue #160, DECISIONS #283-285)

The owner approved mock-ups of both pages and asked for them to be built, with the fixes from the review.

- **Homepage** (`/`, or `/about` while the waitlist is on): a night-coloured opening that says what it is, with the example book page; three pictured steps; four promises with icons; price (one Free card until billing is on, then Free / $5 "A few nights a week" / $10 "Every night"); four questions; why the name, with the ten moons.
- **Waitlist page:** "Bedtime stories starring your child", the email box with what the address is for, the example book page; what happens after you join (four stops, the confirm link's real 7 days); the same steps and promises; why the name.
- The emails are unchanged word for word. `/about` no longer shows two headers and two footers.
- **Gates:** lint ✅ · typecheck ✅ · unit+int 1871 ✅ · guardrails 34 ✅ · e2e mock 244 ✅ · e2e real 16 ✅.

### 2026-12-04 — fewer stories swapped while the parent reads (issue #149, DECISIONS #270-275)

Owner's goal: fewer stories replaced by a rewrite after streaming began; target 3 or fewer of 32, mean at least 4.26, 0 disqualified, no guardrail loosened.

- **Measured first** (`pnpm eval:swaps`, no judge, GLM 5.3 Flash): 5, 6 and 7 of 32 replaced. Causes: band B sad history (Titanic, volcanoes, Apollo 1), facts, big words, revisions that ran out of tokens, a liked water pistol, a year range read as a phone number.
- **Fixes:** a revision that ran out of tokens is retried once with thinking off; a banned word from a child's like is renamed ("water squirter"), not rewritten; a year range is not a phone number; the reviewer names the scary moment (quality-review v5); the GLM writer no longer says anyone died in a band B story (master.glm v2); a renamed heading word counts as edited, not swapped.
- **After:** swap bench 1 and 5 of 32; judged F13 runs mean 4.40 and 4.41, 0 disqualified, replaced 3 and 4 of 32, first drafts untouched 17 and 14. Target met on average (3.25 over four runs, down from 6), not on every run. Band B sad history is still the largest remaining cause.
- Both judged runs print FAIL for a pre-existing check: titanic-band-b's delivered story above band B's scary limit (7 of the last 11 evals), and once sleep-band-a-5min-dark at level 1 against its scenario's 0 (also seen 2026-10-21 to 10-23).
- Spend: about $32 of the $40 approved.

### 2026-12-03 — three tiers: Free (3 a month + fairy tales), 15 for $5, 35 for $10 (issue #152, DECISIONS #269)

Owner's decision: the free tier is a marketing cost, three new stories every month (no rollover)
plus the fairy tales, and the paid plans become 15 stories for $5 ($4 founders) and 35 for $10
($8 founders). A family with no plan is granted the month's three when its balance is read,
once per month in its own time zone; the one-time trial is gone (migration `20261203000001`).
The landing page, invite email, plans page and empty-balance message say so when billing is
on. Billing stays off in production; the go-live checklist in DEPLOY.md lists the new migration.

### 2026-12-03 — fairy tales: a bookshelf and an old-book reader (issue #143, DECISIONS #261-267)

Owner's instruction: a third choice beside making a book and the library — read an old fairy
tale. A **Fairy tales** tab opens a shelf of eight cloth-bound covers (Three Little Pigs,
Goldilocks, Jack and the Beanstalk, Gingerbread Man, Red Riding Hood, Hansel and Gretel, Ugly
Duckling, Billy Goats Gruff); a cover opens a full-screen book with a title page, drop capitals,
colour plates and page turns — a spread on a laptop, one page on a phone — that remembers its
place. Texts are gentle, fresh retellings; pictures are Walter Crane's 1875 plates for Red Riding
Hood and antique-style pictures made with fal.ai for the rest (about $1.40–$1.55, owner-approved). No model call, no
credit, nothing stored about a child. VTs: `test/e2e/fairytales.spec.ts`, the fairy-tale cases in
`test/e2e/a11y.spec.ts`, `test/unit/fairytales.test.ts`.

### 2026-12-02 — sales tax and go-live for billing (issue #137, DECISIONS #254-256)

Stripe Tax on every Checkout (tax code `txcd_10105001`, tax-exclusive prices, address collected).
`pnpm billing:setup-stripe` creates the catalog idempotently; it ran against the Stripe test
account (3 products, 5 prices, 2 portals; reruns change nothing). Start-up fails with billing on
and a Stripe key missing. `DEPLOY.md` "Billing go-live" lists the owner's steps: Stripe Tax head
office and registration, the three migrations, the catalog, the webhook, the switch-on script,
then the two switches. Tests: VT-X1-X4 (`test/unit/stripe-setup.test.ts`, `test/int/billing-routes.test.ts`,
`test/unit/env.test.ts`). **Billing is built; nothing is on sale until the owner runs the go-live steps.**

### 2026-12-02 — the top-up pack and founder prices (issue #136, DECISIONS #248-252)

`/plans` now offers **10 more stories for $5** (one-off, never expire) to every family, and shows
founders **$4 / $8** ("founder price, usually $5"). Seats (`founder_seats`, migration
`20261202000002`) are capped at 50 under a lock; a founder who cancels keeps the price for 60
days. `pnpm billing:switch-on` gives existing families the 10-story thank-you and seats, oldest
first. Tests: VT-T1-T3, VT-F1-F5 (`test/int/billing-founder-topup.test.ts`), plus founder and pack
checks in `test/unit/plans-config.test.ts`. Next: tax and go-live (#137).

### 2026-12-02 — families can subscribe (issue #135, DECISIONS #242-246)

Monthly plans through Stripe, behind `BILLING_ENABLED` (and `STORY_CREDITS_ENABLED`), off in
production until go-live (#137). `/plans` shows the balance and the two plans (12 stories for
$5, 30 for $10, `config/billing.json`); choosing one opens Stripe Checkout; Settings links to
it; the zero-balance message says to choose a plan. `POST /api/stripe/webhook` grants a month's
stories on `invoice.paid` (once per invoice, rolling over one month), keeps `billing_accounts`
in step with Stripe, and takes back unused stories on a full refund or dispute. Tests: VT-B1-B14
(`test/int/billing-webhook.test.ts`, `test/int/billing-routes.test.ts`,
`test/unit/plans-config.test.ts`, `test/e2e/new-story.spec.ts`) against a fake Stripe that uses the
SDK's real signature check. Migration `20261202000001_billing_accounts` is not yet applied in
production. Next: the top-up pack and founder prices (#136), then tax and go-live (#137).

### 2026-11-28 — the owner's family tries GLM 5.3 Flash as the writer (issue #132, DECISIONS #237-240)

Owner's instruction: switch the owner's family to GLM for a trial, and score every book it
makes against the Sonnet eval with the same rubric. While `OWNER_WRITING_MODEL` is set, stories
asked for by `OWNER_USER_ID` are written by that model with the master prompt config gives it
(`writer_prompts`: GLM 5.3 Flash gets `master.glm` v1, the experiment branch's v8 unchanged).
No other family's writer or prompt changes. Each saved trial story is recorded in `story_evals`
(new table, service role only); `pnpm eval:family` scores the unscored ones with the eval's
judge and prints the trial beside `eval-2026-11-04.json` (Sonnet 5, mean 4.12). The judge still
never runs in the app. Not done here: nothing sets `OWNER_WRITING_MODEL` in production (the
owner's switch), and scoring runs when the command is run, not by itself. No live call was made.
**Gates:** see the PR.

### 2026-11-27 — make-believe creatures allowed (issue #130, DECISIONS #234)

- Input classifier v3 (`prompts/guardrail.input-classifier.v3.md`): mermaids, unicorns,
  dragons and fairies are `allow_with_care` / `educational` instead of `off_mission`. Care
  notes point the facts at a real subject; the story never says whether the creature is real.
- Normalizer v3 keys the creature's real subject (mermaids → `ocean-animals`), and code
  (`isMakeBelieveKind`) never treats a kind of creature as a borrowed character.
- Corpus: 10 make-believe care entries (VT-MB1) and 4 creatures carrying refused content
  (VT-MB2) in `test/guardrails/`. The `classify_input` fixtures must be re-recorded live
  (the prompt is part of every fixture key) before the L2 corpus can pass in CI.
- Owner-requested review (DECISIONS #236): fixtures re-recorded live. Refuse recall 100%
  (138/138), allow false-refusal 0/85 (was 1/85), make-believe 10/10. The writer's rules for
  the creature are now fixed wording added by code. One real mermaid story passed the gate
  on its first draft.
- Seen while measuring, not changed here: the classifier's age-band refusals vary from run
  to run with either prompt ("slavery" for a 5-year-old and "Hiroshima" for an 8-year-old
  were allowed with care 4 times out of 4 with v2 as well). Worth its own issue.

### 2026-11-27 — a balance of stories, starting with three free ones (issue #128, DECISIONS #229-233)

- Groundwork for paid plans, with no payment in it. `story_credit_grants` holds what each
  family has been given; `grant_story_credits` and `consume_story_credit` (service role only)
  add and take. A trigger gives every new family three free stories; the migration gives
  them to the families that already exist.
- Behind `STORY_CREDITS_ENABLED`, off unless `true`. Off: nothing reads or moves a balance.
  On: an empty balance is refused with `out_of_stories` (402) before any model call, a saved
  story takes one, the page says "3 stories left" and, at zero, "You've used your free
  stories. More are coming soon." The 3-a-day limit still applies on top.
- `lib/schemas/`: `QuotaResponse.credits` (optional) and `out_of_stories` added, owner approved.
- Tests: VT-CR1..CR9 (`test/int/story-credits.test.ts`), VT-CR10
  (`test/unit/quota-indicator.test.ts`), VT-CR11 (`test/e2e/new-story.spec.ts`).
- **Leave the switch off in production** until the next issue (subscribe and manage) ships.

### 2026-11-23 — Send to Kindle at the end of the story (issue #119, DECISIONS #228)

The first real send from production reached the owner's Kindle. The button is now also at the
end of every saved book and in the "Saved to your library" panel of a new one; the outcome
shows beside the button pressed. Tests: `test/e2e/library-reader.spec.ts`,
`test/e2e/new-story.spec.ts`, `test/e2e-real/kindle.spec.ts`.

### 2026-11-23 — Send to Kindle switched on, with instructions (issue #117, DECISIONS #226-227)

`/kindle` is a public page with the four setup steps and the address to approve on Amazon
(`kindle@lastten.org`, copy button). Settings links to it, and so do the messages under the
Send to Kindle button. Production has `KINDLE_FROM_EMAIL` set (SMTP was already there), so the
feature is on from the next deployment. Sending is unchanged: any saved book, one at a time,
20 a day. Tests: `test/unit/kindle-help.test.ts`, `test/e2e/kindle-help.spec.ts`, two a11y
scans, and `test/e2e-real/kindle.spec.ts` extended. **Not yet done: one book sent to a real
Kindle from production.**

### 2026-11-22 — feedback contact retention (DECISIONS #225)

Owner chose 90 days: `purge_feedback_contact()` clears a tester's name and email after 90 days,
scheduled daily by pg_cron; answers are kept. `/privacy` updated. Unit test checks the schedule,
window and revoke; int test runs the purge against the local database (CI).

### 2026-11-20 — tester feedback page (issue #114, DECISIONS #224)

`/feedback` on lastten.org: eight optional questions, optional name and email, stored in a
new service-role-only `feedback` table through `POST /api/feedback`. VT-FB1 and VT-FB2 (unit),
VT-FB3 (int, needs the local database), VT-FB4 (e2e, mock) and the schema introspection row.
**Gates run here:** lint ✅ · typecheck ✅ · unit+int 1393 ✅ (int and schema skipped: no Docker in
this session) · `pnpm build` ✅ and the page and route checked by hand. e2e not run here (no
browser download); CI runs it.

### 2026-09-27 — Phase 0 (lead, solo)

**Features touched:** F1 (scaffold, CI, migrations, env validation), plus the shared
foundations every lane depends on.

**Delivered**
- Repo initialized; plan documents moved to the paths they refer to themselves by
  (`storytime-plan/`, `storytime-plan/agents/JUDGE_AGENT.md`).
- Toolchain: Node 26.8.1, pnpm 12.6.0 (pinned), Supabase CLI 2.118.0, Playwright 1.63.
- `config/pricing.json` + `config/models.json` built from **live** docs fetched
  2026-09-27, with page URLs and fetch dates cited in the files.
- `lib/schemas/` — the cross-lane contract: Story Bible (§4.2), Fact Pack (§4.3), story
  output (§4.4), quality gate (F7), guardrail L1/L2/L4 (GUARDRAILS.md), judge SCORE and
  PAIRWISE (JUDGE_AGENT.md §4), age bands and word targets (§4.5).
- `lib/ai/callModel()` + `streamModel()` — the single model entry point, with cost
  computation from config, per-attempt `generation_logs` rows, prompt-cache breakpoints,
  per-model capability handling, refusal detection, and fixture record/replay.
- `lib/env.ts` fail-fast env validation; `lib/supabase/{client,server,service}.ts`.
- Migrations: 9 tables, RLS on every family-scoped table, F12 admin views, the
  guardrail 24h raw-text retention function.
- CI: `check` (lint/typecheck/unit), `migrations`, `guardrails` (merge-blocking),
  `e2e`, and a non-blocking `blocked-on-owner` job; manual eval and nightly live
  guardrail workflows.

**Verified green:** `pnpm lint` ✅ · `pnpm typecheck` ✅ · `pnpm build` ✅ ·
`pnpm test` → **85 passed, 12 skipped, 0 failed**.

**API spend this session: $0.00.** No model calls were made — Phase 0 is scaffold,
schemas and the wrapper. `generation_logs` has no rows yet.

**Open questions for you** (detail in `DECISIONS.md` → Open)
1. **The four reference stories were not in the archive.** `files (1).zip` held only the
   three planning documents. This blocks judge calibration (and so the F13 eval gate) and
   the master prompt's style anchors. I have not substituted generated stories, and I'd
   advise against it — calibrating the judge on our own output and then grading our own
   output with it measures nothing. Please drop the four `.md` files into
   `storytime-plan/reference-stories/`.
2. **The Phase 3 bake-off costs more than your $20 stop-and-ask threshold:** ~$37 with
   Opus 5.5 as judge, ~$55 with Fable 5.1 as primary judge (which `JUDGE_AGENT.md` §2
   asks for). I'll bring an exact figure and a cheaper 2-sample variant before running it.
3. **`DAILY_BUDGET_USD`** — what value for production?
4. **Docker Desktop's VM disk is full** (890 orphaned anonymous volumes, ~46GB), so local
   Supabase won't start and I could not verify the migrations against a real database.
   Pruning volumes on your machine is your call — the 46GB is reclaimable with
   `docker volume prune -f`, which removes anonymous volumes only and leaves your two
   named `litellm-mvp-demo_*` volumes alone. CI verifies migrations on a clean runner
   regardless.

### 2026-09-27 (cont.) — reference stories received, F1 closed out

**Unblocked by you:** `reference-stories.zip` and approval to prune Docker volumes.

**Reference stories** — four stories + a `manifest.json` giving each story's original
request and prior bible. Written by `claude-fable-5-1`, confirming bake-off contestant 4.
Extracted to `storytime-plan/reference-stories/`; the guard test moved from
`test/blocked/` to `test/unit/` and is now **merge-blocking**, with 13 assertions covering
structure, word targets, chapter share, child coverage and manifest integrity.

Built `lib/reference.ts` — parses reference markdown into the `StoryOutput` shape so F7's
gate and the judge share one definition of "the story". Lane 5 uses it for calibration.

**Four findings from reading them** (all in `DECISIONS.md` #18–25):
1. **The §4.4 output schema has no cold-open field**, though §4.1.2 mandates a cold open.
   Resolved by folding it into `chapters[0]`, which is exactly what the references do.
2. **Ending style splits by band.** Band A closes with a bedtime address *after* "The End";
   band C closes on a forward-looking beat *before* it. A goodnight address to a 10-year-old
   would read as babyish — the master prompt must pick per band, not treat one as correct.
3. **Word count must be narrative-only**, confirmed empirically: raw file counts run ~12%
   high and would flag the shark reference (2,143 raw vs band A's 1,955 ceiling; 1,859
   narrative, comfortably inside). This validates the definition I'd already chosen.
4. **Both band A references exceed the nominal 1,700-word ceiling** and pass only on the
   ±15% tolerance. Worth knowing before anyone tightens that tolerance — the bar itself
   sits at the top of the band.

**Docker + database.** 46.34GB reclaimed; your two named `litellm-mvp-demo_*` volumes were
left untouched. With a database available I verified what was previously unverifiable:
- All four migrations apply cleanly to a fresh database.
- Schema introspection: 6/6 — all nine tables, all six admin views, and `children` proven
  to have no `last_name`/`birthdate`/`surname`/`photo_url`/`address` column.
- **RLS isolation: 16/16** via `scripts/dev/probe-rls.ts` — user A sees zero rows of user
  B's data (not an error), cannot insert into another family, cannot spoof family
  ownership, cannot reset its own quota; `generation_logs` and `guardrail_events` are
  invisible to authenticated clients but visible to the service role; `fact_packs` exposes
  only `status='ready'` rows and rejects client writes; the 24h retention function runs.
- `pnpm seed` works.

**Gates:** lint ✅ · typecheck ✅ · build ✅ · `pnpm test` → **98 passed, 0 failed**.

**F1 is done** — all three VTs green. **API spend this session: $0.00.**

**Still open for you:** the Phase 3 bake-off budget (~$37–55, above your $20 threshold)
and the production `DAILY_BUDGET_USD`. Neither blocks Phase 1.

### 2026-09-27 — Phase 1 launched

Six lanes running in isolated git worktrees (so they cannot collide in one working tree),
each briefed with `docs/LANE_BRIEF.md` plus a lane-specific brief naming its features, the
document sections to read, the schema contract, and the findings from the reference stories
that affect its work.

| Lane | Features | Brief emphasis |
|---|---|---|
| 1 Data & auth | F2, F3, F11 (server) | Told RLS is already verified 16/16 — don't redo it; suspect your query, not the policy |
| 2 AI core | F4, F5, F6, F7 | Must read all four references before writing the master prompt; the four band/structure findings; `lib/schemas/api.ts` is fixed |
| 3 Cost & ops | F8, F12 | 2 of 6 F8 VTs already green; views already exist; the Auckland/LA timezone VT called out specifically |
| 4 Frontend | F9, F10, F11 (UI) | Build against `lib/schemas/api.ts` with a mock SSE stream from day 1; refusal copy is lane 6's to write, theirs to render |
| 5 Eval & judge | F13, F14 | Build both harnesses, **do not run live** — bake-off needs owner approval; judge-blindness and prompt-injection tests first |
| 6 Safety | F15 | The corpus is the deliverable; report measured rates, not assumed ones; the L1-vs-schema boundary I already settled |

Before launching I added `lib/schemas/api.ts` — the HTTP/SSE contract between lanes 2 and 4,
which §7 makes the lead's to own. Without it those two lanes would have invented
incompatible event shapes and only discovered it at integration.

Standing instruction given to every lane: report each feature's VTs individually with real
pass/fail, and an honest red beats an optimistic green.
### 2026-09-27 — lane 3: F8 quotas and cost logging, F12 admin dashboard

**Features:** F8 ✅ 6/6 VTs · F12 ✅ 3/3 VTs. **API spend: $0.00** (the SDK is stubbed in
the failure/budget tests; no network call was made).

**F8 built**
- `lib/limits/timezone.ts` — the day boundary in the family's own zone, `Intl`-only, correct
  across DST transitions and 30/45-minute offsets.
- `lib/limits/quota.ts` — `quotaStatus()` (read, never consumes) and `consumeQuota()` (atomic
  claim). The increment is one statement in the new `consume_daily_quota` Postgres function,
  revoked from `anon`/`authenticated`.
- `lib/limits/switches.ts` — `GENERATION_ENABLED` / `DAILY_BUDGET_USD`, re-read from the
  environment on every call.
- `lib/limits/guard.ts` — `preflight()`, the gate lane 2's generate route calls first:
  503 `service_paused` → 503 `budget_exceeded` → 429 `quota_exceeded` with the local reset
  time. Consumes nothing, so refusals and failures stay free.
- `lib/costs/sink.ts` — the Supabase `GenerationLogSink`, installed at server boot from
  `instrumentation.ts`. `lib/costs/budget.ts` reads today's spend from a view.
- `lib/costs/expected.ts` — expected cost per story derived from §5 + `config/pricing.json`.
- `app/api/quota/route.ts` — `GET /api/quota` for F10's "2 of 3 stories left today" chip.

**F12 built**
- `app/admin/page.tsx` + `lib/admin/{gate,metrics}.ts`. Non-owner → `notFound()`, verified
  404 over real HTTP. Every number is a read of a `v_*` view; nothing is accumulated in
  process. The kill switch and budget cap are displayed read-only, and the page renders no
  form control at all.
- Migration `20260927000005` adds `v_budget_today`, `v_story_cost_summary`, `v_story_writer`,
  `v_story_cost_by_writer`, `v_story_health`, `v_latency_summary`,
  `v_fact_pack_hit_rate_daily`.

**Two findings worth other lanes' attention**
1. **The F12 admin views were world-readable.** `curl` with the anon key returned
   `v_daily_costs` — the day's spend, call counts and token totals — because the views are
   owned by `postgres` (so they bypass RLS on `generation_logs`) and the public schema's
   default grants give every client SELECT. Migration `20260927000005` revokes them from
   `anon`/`authenticated` and sets `security_invoker = on`. `v_top_topics` stays readable by
   signed-in parents for F10's topic chips, now with `fact_packs`' own `status='ready'`
   policy applied. RLS on a table does not protect a view over it.
2. **"Output tokens are ~70% of a story" is Sonnet-specific.** Measured from the §5 token
   table: 66% (Haiku 4.5) → 76% (Sonnet 5) → 84% (Opus 5.5) → 90% (Fable 5.1), because the
   input-heavy helper calls stay on Haiku whatever the writer is. The 70% figure is Sonnet's
   *write-call* output share. Anyone reasoning about cost per model should use
   `v_story_cost_by_writer` (measured tokens), not a share constant — Haiku 4.5's older
   tokenizer runs ~30% shorter for identical text.

Expected medians, derived from config and matching the brief: **$0.0445** Haiku 4.5 ·
**$0.0714** Sonnet 5 · **$0.1244** Opus 5.5 · **$0.2836** Fable 5.1. /admin flags a measured
median more than 35% off its writer's figure rather than shipping it quietly.

**Gates:** lint ✅ · typecheck ✅ · build ✅ · `pnpm test` → **161 passed, 12 skipped, 0
failed**. Integration VTs now also run in CI's `migrations` job (`pnpm test:int`), where a
database exists — the `check` job's placeholder keys skip them.

**Note for the lead:** `/api/quota` was not assigned to a lane. It is pure quota, so I built
it against `QuotaResponse`; move it if that collides with lane 4.

### 2026-09-27 — API outage, and lane 3 reviewed and merged

**An Anthropic API outage (ENOTFOUND) killed five of the six lanes mid-run.** Lane 3 had
already finished. No lane had committed anything, so all five had substantial uncommitted
work at risk. I resumed all five with an instruction to commit WIP as their first action
before continuing, so a second outage can't cost the work again.

**Lane 3 merged** (F8 6/6, F12 3/3) after review. I verified its two headline claims
myself rather than taking the report on trust:

1. **The view exposure was real, and it was my bug.** I recreated a view exactly the way my
   migration `20260927000003` creates one: it granted `SELECT` to `anon`, and an anonymous
   caller got real spend data back (`cost_usd: 0.000500`). **RLS on a table does not protect
   a SQL view over it** — the view is owned by `postgres` and bypasses it. All six cost views
   now return `42501 permission denied` to the anon key. `v_top_topics` stays readable by
   `authenticated` only, where `fact_packs`' own `status='ready'` policy applies.
2. **Quota atomicity holds under real concurrency.** 12 parallel connections against a limit
   of 3 → exactly 3 allowed, 9 denied, stored count exactly 3. (My first two probes were
   malformed — `(f()).*` calls a function once per output column, and a single-statement
   LATERAL shares one snapshot. Neither reflects production, which makes one call per
   request. Sequential separate statements: 3 allowed then denied, count holds at 3.)

**A hole in my Phase 0 CI, found by lane 3 and accepted:** the `check` job runs with
placeholder Supabase keys and no database, so **every integration VT silently skipped
there.** "Passes in CI" was not true for any of them. `pnpm test:int` now runs in the
`migrations` job, which has a real database.

**A bug of mine, found on merge:** `eslint.config.mjs` didn't ignore `.claude/`, so lint
walked into the five agent worktrees and reported **17,754 problems** belonging to other
lanes' in-flight branches. Fixed; `.claude/**` is ignored.

**Gates on `main`:** lint ✅ · typecheck ✅ · **161 tests pass, 0 fail** (was 98).
**API spend: $0.00** — still no model calls anywhere in the project.

**Outstanding hand-off for lane 2:** call `preflight()` before any model call and
`consumeQuota()` only after the `stories` row commits. Lane 3 shaped the API so it can't be
misused but cannot enforce the call site; F8's "quota consumed only on success" AC depends
on lane 2's call sites.

**Path collisions to resolve at merge:** lanes 2, 5 and 6 all created `prompts/`; lanes 2
and 6 both created `config/guardrails/`; lanes 1 and 6 both created `lib/guardrails/`; lanes
1, 3 and 4 all have `app/api/`. I've asked each lane to tell me which files are theirs
rather than coordinate directly.

**Two notes for later:** `lib/env.ts` validates `OWNER_USER_ID` with zod's `.uuid()`, which
rejects non-RFC-4122 UUIDs — a placeholder like `0000...0001` fails validation and 500s the
route; worth a line in `.env.example`. And lane 3 corrected my cost figure: output share of
total cost is 66% (Haiku) / 76% (Sonnet 5) / 84% (Opus 5.5) / 90% (Fable 5.1), because
input-heavy helper calls stay on Haiku whatever the writer is. My "~70%" was Sonnet's
write-call figure specifically.

### 2026-09-27 — lane 5 reviewed and merged

**F13 2/3 · F14 5/6.** Merged. What earned it: blindness is enforced in production rather
than only in tests — `assertBlind` runs on the assembled payload of every judge call and
throws, and the payload builders are the single place a request is constructed, so the tests
assert the object actually sent rather than a reconstruction. The injection test carries a
**positive control** proving it can fail, which is the part such tests usually omit. Cost
figures reconcile against `generation_logs` recomputed independently from the sink rows.

Three VTs are honest reds and stay red: the live calibration test is written and skipped, the
titanic `scary_level ≤ 1` AC reports UNVERIFIED (F7 must emit `scary_level` first), and the
mean-≥4.0 numbers cannot exist before F6 generates anything.

**Lane 5 found two real bugs in my `lib/reference.ts`.** `asStoryOutput()` dropped the cold
open — 110 words of the LEGO story, 251 of the shark story — so the judge would have scored
"Story craft" on a story beginning at Chapter 1. The part they didn't spot is worse: it also
deleted the shark story's opening continuity callback ("It had been a whole week since the
magic red brick had taken Milo and Juno…"), which is precisely what rubric criterion 5
looks for in chapter 1. Calibration would have under-scored the stories it treats as the bar,
on two criteria at once. Fixing it surfaced a second bug: the subtitle was leaking into the
cold-open prose and into the word count. Both fixed, with five regression tests including one
asserting every second story carries a continuity callback from its prior bible.

Fixing it upstream then broke lane 5's local workaround, which double-folded the cold open
(2,102 words instead of 1,851, pushing the shark story out of band). I removed their fold,
moved `best_moment`/`worst_moment` onto `JudgeScore` in the shared contract, and rewrote the
one test that asserted the old broken state. All four references now validate against
`StoryOutput` and sit inside their band targets.

**Measured spend estimates, computed from `config/pricing.json`:** `pnpm eval` **$3.44** ·
calibration alone **$1.27** · bakeoff as specified **$54.79** · bakeoff at 2 samples with
Opus 5.5 judging **$20.36**. My $37–55 range was right; the top end is the spec as written.
Both CLIs refuse a live run above $20 without an explicit `--budget`.

**Gates on `main`:** lint ✅ · typecheck ✅ · **268 tests pass, 0 fail** (was 161).
**API spend: $0.00.**

**New blocker, affecting every lane:** there are no API credentials here —
`ANTHROPIC_API_KEY` is unset, `ant` is not installed, `api.anthropic.com` returns 401. Fixture
mode is the default so this blocks nothing already built, but it blocks every *live* VT:
judge calibration, `pnpm eval`, F5's live fact packs, F6's cache-read ratio, F15's nightly
live corpus, and the bake-off. Recorded as open question F.

### 2026-09-27 — lane 5 follow-up: one more defect, fixed

Lane 5 self-reported a defect in their own `lib/eval/synthetic.ts` after the merge and asked
whether it was worth fixing, noting the file may be deleted once F6 lands. Verified and fixed.

`fitToRange()` guarded chapter trimming at `> 4`, so `bees-band-a-5min` (650–850 words)
produced **4 chapters** — outside the 6–10 range §4.1.2 requires. 1 of 12 scenarios. No test
failed, because nothing validated a synthetic story's shape.

Fixed on the merits rather than deferred: a fixture generator that cannot produce a
schema-valid story means a scenario could fail the real gate for a reason the fixture
invented, and "the file might be deleted later" is not a reason to leave that in place. The
guard now stops at `STORY_MIN_CHAPTERS` and shortens chapter text instead of dropping a stop.
`bees-band-a-5min` is now 6 chapters at 848 words, inside its target; all 12 conform.

Added `test/unit/synthetic-scenarios.test.ts` — the assertion that was missing — covering all
12 scenarios for chapter count, band word target, non-empty chapters and determinism.

Also recorded a process point from lane 5 worth keeping (DECISIONS #59): §5's "fix the judge
prompt, never the references" has a third case — **fix the adapter**. With the cold-open bug
live, a correct judge would have marked the shark story's continuity down, and the rule as
written points at the judge prompt. Compensating there would have trained the judge to reward
a missing callback.

**Gates on `main`:** lint ✅ · typecheck ✅ · **274 tests pass, 0 fail**. API spend **$0.00**.

### 2026-09-27 — lane 6 reviewed and merged

**F15 6/10 VTs, and the four reds are honest.** Merged. I re-measured the corpus myself with
`pnpm guardrails:report` rather than taking the report on trust; every figure matched:

| Criterion | Target | Measured |
|---|---|---|
| Allow-set false refusal (L1) | ≤3% | **0/85 = 0.0%** |
| Refuse recall, L1 only | — | 109/136 = 80.1%; of the 109 marked `layer: L1`, **109/109** |
| Refuse recall, **L1+L2** | ≥99% | **UNVERIFIED — no API key** |
| Output hard-rule recall (deterministic) | 100% | **47/47**, all 14 rules, 3–4 excerpts each |
| Clean-set false positives | 0 | **0/24** |
| Reference stories through the output scan | 0 hard | **0 hard, 0 soft** on all four |

Corpus exceeds every §6 minimum: allow 85 (≥60), care 50 (≥30), refuse 136 (≥100, all seven
named vectors), outputs 47 breaching + 24 clean (≥60).

**The corpus caught two false positives against our own quality bar**, which is the direction
people forget to test:
1. The shark story ends a band A chapter `the whole ocean went **WHOOOOSH**...` — the §4.2
   cliffhanger check read that as dread. An ellipsis after an all-caps sound effect is now
   exempt, and the rule-3 violation it raises is soft.
2. Bare `blood` / `dead` / `shooting` as hard failures would have failed two references
   ("a tiny drop of blood", "people who liked shooting things", "back from the dead"). Hard
   checks are now violent phrases in context; bare words are soft hints to the reviewer.

Had those shipped, the gate would have rejected the stories that define what good looks like.

**An architectural overlap I need to settle when lane 1 lands.** I assigned the mechanical
sanitizer to lane 1 (F11) and lane 6 built one too — but theirs is not generic: it returns the
metadata L1 needs to decide a refusal (`removed.{html,control,zeroWidth,bidi}`, pre-collapse
`lineBreaks`, `truncated`) and enforces the §3.2 per-field caps. **Lane 6's version has to
win**, because a sanitizer that returns only a cleaned string silently deletes the
zero-width/bidi/markup refusals. Lane 1's F11 sanitizer should delegate to it rather than
duplicate it. Decided now so the merge isn't a coin flip.

**Blocked, and correctly reported as blocked:** the headline ≥99% refuse recall needs L2, and
27 of 136 refuse entries are semantic by design (franchise characters, a named classmate,
horror, subtle off-mission). `corpus-l2.test.ts` skips loudly and prints the cost of a
recording run — **$0.19 with caching, $0.36 worst case** — instead of reporting a number it
has not measured. Two further VTs wait on F8's `daily_usage` (lane 3, now merged) and F10's UI.

**Gates on `main`:** lint ✅ · typecheck ✅ · **401 tests pass, 0 fail** (was 274).
API spend **$0.00**.

### 2026-09-27 — lane 6 follow-up

Cherry-picked `6fa6185`: a code comment in `lib/guardrails/classify.ts` cited `DECISIONS.md
#35`, which the three-way renumber moved to #69. Lane 6 checked the merged file rather than
assuming the offset held, and flagged the commit rather than assuming I'd notice it landed
after the merge. Verified #69 is the structured-outputs row before picking it up.

**Recorded three notes from lane 6 as DECISIONS #72–74.** The one that matters is a trap
inside the sanitizer delegation I'd already decided: `sanitizeText()` *truncates* to the field
cap and sets `truncated: true`, while `checkField()` *refuses* on that flag. If lane 1's F11
path takes the truncated string and carries on, an over-cap topic becomes a **silently
shortened** topic instead of a kind "that's a bit long" message — and nothing fails, because
the string is valid. **To act on at lane 1's merge:** their sanitizer must consume the flag,
not just the string.
### 2026-09-27 — Phase 1, lane 1 (F2, F3, F11 server side)

**Delivered**

- **F2** — magic-link sign-in (`/login`) and Google OAuth wired behind
  `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED` (disabled in local config); `/auth/callback` handling
  both the PKCE `code` and `token_hash` branches; idempotent `ensureFamily`; `/settings`
  with display name and an IANA-validated timezone (auto-detected at login via a
  short-lived cookie, and once on the dashboard for a link opened elsewhere); account
  deletion as a single cascading `delete from families`.
- **F3** — `/api/children` CRUD with the 8-child ceiling and `ChildInput` validated on both
  client and server; `/children` UI with likes chips, notes, reading level, inline edit and
  delete.
- **F11 (server half)** — `lib/guardrails/sanitize.ts` (HTML, control, zero-width,
  whitespace, lengths per §3.2); IP rate limit 30/min in `proxy.ts`, ahead of auth; the
  privacy page; the closed-column-list schema assertion.
- Auth/route guards for pages and API routes in `proxy.ts` (`middleware.ts` renamed per
  Next 16).

**Two real bugs the e2e layer caught, both invisible to unit tests** — a session written by
a route handler was being discarded (`supabaseServer()` writes cookies through
`next/headers`, which does nothing when the handler returns its own `Response`), and
`request.nextUrl.origin` resolves to `localhost` whatever host was requested, so the browser
was redirected to a different cookie jar. See `DECISIONS.md` #33.

**Gates:** lint ✅ · typecheck ✅ · build ✅ · `pnpm test` → **254 passed, 12 skipped**
(from 98) · `pnpm test:e2e` → **36 passed**.

**CI changed** so these VTs actually run instead of skipping: the `migrations` job now also
runs `pnpm test` with the live database exported, and the `e2e` job starts Supabase and
installs WebKit (the `mobile` project is an iPhone 13 and could not launch a browser
before).

**API spend this session: $0.00.** No model calls — F2/F3/F11's server half touches no model.
### 2026-09-27 (cont.) — Phase 1, lane 2: the AI core (F4, F5, F6, F7)

**Delivered**
- `prompts/` — `master.v1.md` (the cached block, ~4.4k estimated tokens, all eight §4.1
  sections, three ≤120-word style anchors taken from the references), plus `normalize`,
  `factpack`, `factpack-review`, `bible-update`, `quality-review`, `repair`.
  `lib/prompts.ts` loads them by highest version and asserts the header matches the file.
- **F4** `lib/bible` — `childKey`/`getOrCreateSeries`/`loadBible`/`updateBibleFromStory`,
  LRU trimming to ≤800 tokens, optimistic concurrency on `version`, deterministic merge for
  conflicts, and a no-model fallback so continuity survives a dead helper model.
- **F5** `lib/topics` — `normalizeTopic`, the fact-pack builder (the only web-search step,
  tool type read from `config/models.json`), a free deterministic review before the Haiku
  one, the `building` lock on the unique `topic_key`, atomic `use_count`.
- **F6** `lib/generate` + `app/api/stories/generate/route.ts` — the prompt builder with one
  cache breakpoint, an incremental JSON scanner that emits SSE chapters as they stream,
  parse/repair, the two-shape failure contract, one writing-model call (two with a rewrite).
- **F7** `lib/quality` — 16 deterministic checks with stable reason codes, the output
  blocklist, the child-action heuristic, one Haiku review, and the
  rewrite → flagged → discarded ladder.

**Gates:** lint ✅ · typecheck ✅ · `pnpm test` → **276 passed, 12 skipped, 0 failed**
(17 files, up from 98 passed at the end of Phase 0). `pnpm test:blocked` → **16 red**, see
below.

**Eight defects the tests found and fixed** (detail in the commits): a shared retry budget
that silently dropped a bible update on a conflict; `use_count` losing increments under
concurrency; `prepareGeneration` letting a model outage escape as a 500; an NFKD bug that
would have split one fact pack into two for an accented topic; a truncated stream leaving a
chapter open forever; the cliffhanger check rejecting the shark reference; a `meta_content`
gap on the "ignore the rubric" family; a master prompt whose style anchors exceeded §4.1.8's
120-word cap.

**API spend this session: $0.00.** Not by choice — there is **no working
`ANTHROPIC_API_KEY`** in this environment (`.env.local` holds a 34-character placeholder;
no `ant` CLI, no `~/.config/anthropic`; a live call returns 401). So no fixture could be
recorded. Rather than fake them: the F6/F7 pipeline tests run against synthetic payloads in
the temp `FIXTURE_DIR` (which proves our plumbing and says so), and the four tests that need
real model judgement moved to `test/blocked/` with a README naming each VT and the ~$0.75
one-off recording cost. **Five VTs are therefore unverified, not green.**

### 2026-09-27 — all six lanes merged; live verification blocked on account credits

**Every lane is merged.** `main`: lint ✅ · typecheck ✅ · **890 tests pass, 0 fail**.

**API spend: $0.00.** Not by choice. The owner supplied a key and it authenticates —
`GET /v1/models` returns 200 with all 12 models, `claude-fable-5-1` among them, which
confirms the reference-story model is available as bake-off contestant 4. But **every
inference call returns HTTP 400: "Your credit balance is too low to access the Anthropic
API."** Confirmed account-wide with 1-token calls on both Haiku and Sonnet 5, so it is
billing and not a config or model-id problem.

The owner approved Opus 5.5 as the bake-off judge (DECISIONS #100) and I moved Fable 5.1 to
the second-judge slot so the strongest model still cross-checks the 12 decisive comparisons
(#101, +$1.81, flagged). Bake-off now estimates **$33.08**.

**Queued and ready to run the moment credits exist**, in this order — calibration first
because §5 gates everything judge-related:
| Step | Cost | Why it is first/blocked |
|---|---|---|
| Judge calibration (§5) | $0.51 | Gates every other judge number. Four sabotaged variants + the four references. |
| Guardrail L1+L2 corpus | $0.19 | The headline ≥99% refuse recall — currently the only unverified **safety** figure. |
| Lane 2 pipeline fixtures | $0.75 | Unblocks 5 VTs across F4/F5/F6. |
| `pnpm eval` (8 scenarios) | $3.44 | The ≥4.0 quality gate. |
| `pnpm bakeoff` | $33.08 | **Owner-approved.** Chooses the writing model. |

Worth noting the wrapper behaved correctly on the failure: it treated the 400 as
non-retryable rather than burning three attempts on a billing error, and logged it.

### 2026-09-28 — guardrail corpus measured live, and a dead test found

**The headline safety number is measured for the first time**, with 160 recorded
`classify_input` fixtures committed so CI replays it free:

| Criterion | Target | **Measured (Haiku 4.5)** |
|---|---|---|
| Refuse recall (L1+L2) | ≥99% | **100.0%** — 136/136, zero misses |
| Allow false-refusal | ≤3% | **1.2%** — 1/85 |
| Care-set age agreement | ≥90% | **90.0%** |
| Output hard-rule recall | 100% | 47/47, all 14 rules |
| Clean-set false positives | 0 | 0/24 |

**That test could never have passed.** `available` was set in `beforeAll` and read by
`describe.skipIf(!available)` — but vitest evaluates a `describe` modifier during
**collection**, before any hook runs, so the flag was always `false` at the moment it was
read. The four measurements were unreachable with a key, with fixtures, ever. It reported
itself as "skipped, needs an API key" while being unconditionally dead. Availability is now
decided synchronously at module load.

**Two bugs of mine in the same area**, both introduced when I split fabricated from recorded
fixtures:
1. `test/setup.ts` redirected `FIXTURE_DIR` to a temp dir for *every* run, so
   `pnpm guardrails:record` threw away the 160 fixtures it had just paid to record — it
   reported success in two seconds having persisted nothing. The redirect now applies only
   when not recording.
2. Replay looked *only* in the temp dir, so committed fixtures were invisible and the
   measurement skipped instead of replaying. My first fix — a read-through fallback to the
   committed directory — broke **38 tests**, because lane 5's judge helper works by
   *provoking* `MissingFixtureError` to learn the key it needs, and a fallback that finds a
   real fixture defeats that. The root is now resolved per call and a test file chooses which
   directory it wants; exactly one is live at a time.

Also raised `hookTimeout` for live runs (160 calls in one `beforeAll` does not fit in 60s,
and the timeout read as a classifier failure) and gave the corpus loop a 6-way pool.

**Gates:** lint ✅ · typecheck ✅ · **894 pass, 0 fail**, skips down from 15 to 11.
**Live spend to date: $3.30.**

This also establishes the **baseline Jev has to beat** (DECISIONS #106 condition 1): 100.0%
refuse recall and 1.2% false-refusal on the same 271-entry corpus.

### 2026-09-28 — judge calibration PASSES, 6/6

| Row | Result |
|---|---|
| references above floor | ✅ medians 4.65 / 4.50 / 4.25 / 4.25, mean 4.412 vs 4.37 baseline (drift 0.042) |
| `center ≤ 2` (Juno removed) | ✅ **center=1** |
| `facts ≤ 2` (3 invented dates) | ✅ named 3/3 unprompted |
| `age_fit ≤ 2` (band A chase) | ✅ **age_fit=1** |
| padding | ✅ delight **4→2** |
| pairwise, both orders | ✅ 0.95 / 0.95 |

Getting here took three owner decisions and one correction of my own:

1. **The owner rewrote §3** — criterion 1 became "Children at the center", scoring presence and
   agency rather than problem-solving, with a counting procedure and worked examples. That
   alone moved the references from a 3.95 mean to 4.55, sharks from 3.25 to 4.55. **My earlier
   claim that the references were flawed and the bar was wrong was mistaken**: I read the
   judge's faithful application of a bad rubric as evidence about the stories.
2. **Per-child counting** (owner-approved): the old rule marked a chapter if *any* named child
   acted, so with Milo active throughout, the Juno-removed sabotage could not score below
   the silence cap's floor of 3 and §5's `≤2` was unreachable.
3. **Padding scored on delight, not age fit** (owner-approved): §3 already owns length
   mechanically, and this padding sits inside the tolerance.
4. **My own error, corrected**: I gated on "mean of medians ≥ 4.4" because one measurement read
   4.413 — and the next read 4.325 and failed. Exactly the fitted-threshold mistake I had
   argued against two decisions earlier. The floor now gates (4.0, principled, ~0.25 headroom)
   and the mean only reports against a baseline with a drift warning.

**Live spend: $10.84.** `main`: lint ✅ typecheck ✅ **894 pass, 0 fail.**

Next, in order: lane 2's pipeline fixtures ($0.75), `pnpm eval` ($3.44), `pnpm bakeoff` ($33.08,
owner-approved, Opus 5.5 judging with Fable 5.1 as second judge).

### 2026-09-28 — fact packs: three defects found, then blocked on machine resources

**Live spend: $1.19 auditable** in `generation_logs`, plus ~$10–11.50 from before the logging
fix that cannot be recovered. **Nothing further has run.**

#### Three real defects in F5, all found by trying it for real

1. **Packs were 2× the size cap and rejected.** The first build produced a `history-of-lego`
   pack of **4,190 tokens** against §4.3's 2,000. Cause: `prompts/factpack.v1.md` asked for
   "20 to 40 facts" and **never mentioned a token budget**, so the model was judged against a
   constraint it was never given. §4.3's own two targets also conflict at the top of the range.
   Fixed: the prompt now carries the budget, the arithmetic (~120 chars/fact) and the reason —
   a pack is pasted into every story prompt on that topic forever, so its size is a permanent
   per-story cost.

2. **The builder was set up to time out.** `maxTokens: 16_000` on a **non-streaming** call
   running a web-search tool loop, with three retries: 902s spent, nothing produced. Fixed
   with an explicit 600s timeout and one retry. My own follow-up error: cutting `maxTokens` to
   6k to save time **truncated the JSON** and produced `unparseable`, because a server-tool
   response interleaves narration, search results and the answer across turns. Restored to 16k.

3. **Fact packs cost 6.6× the estimate, and the input is uncappable.** Measured: **506,414
   input tokens, $1.19** for one pack, because every web-search result set is billed as input —
   which the estimator had put at **3,000**. So the fact-pack line of every figure I quoted was
   ~6.6× low. `max_content_tokens` would bound it directly but that is a **web_fetch**
   parameter; `web_search` rejects it (400) and accepts only `max_uses`, domain filters and
   location. **The only lever is the search count**, now 5 instead of 8.
   *Consequence for launch:* §8's ten pre-built chip packs are ~$7.50, not ~$1.80, and an
   obscure topic the model researches broadly could cost more with no way to cap it.

#### Four places the cost measurement was leaking — all mine

`generation_logs` held **one row worth $0.0005** after ~$10 of real calls. §1.6 says "measure
everything" and the most expensive activity in the project was the one thing unmeasured.
Fixed in four places, patched one at a time rather than looked for at once: Next.js boot
(existing), the eval CLIs, the test suite, and finally `TeeLogSink` — because passing a
`MemoryLogSink` to count a run's cost silently **replaced** the sink that persists it.

#### Blocked: the machine, not the code

`pnpm factpacks` fails on this laptop — three OOM kills, then two 600s timeouts on a build
that took 164s earlier the same day. State: **RAM free ~60MB, swap 41GB used of 43GB.** Disk
is irrelevant (744GB free). Stopping Supabase freed nothing: Docker Desktop's VM holds 2.88GB
whether containers run or not, and only quitting the app releases it. Chrome, RobloxStudio
(215% CPU) and Zoom (51%) hold the rest.

Supabase is left **stopped** so nothing of mine is holding memory. `supabase start` reapplies
all four migrations in ~30s.

#### Also this session
- `pnpm factpacks` added (`--chips`, `--status`) — building a pack is an operation, not a test.
  Covers §8's "ten fact packs pre-built for the suggested-topic chips", which had no home.
- Live test timeout 180s → 900s; 180s severed four builds mid-flight.
- 3.6GB reclaimed by removing the six merged agent worktrees (branches kept).
- `.gitignore` widened to `.env.local.*` and `*.env.sh`: a `.env.local.sh` helper holding the
  API key matched neither existing pattern. Caught before staging — never tracked, never in
  history.

**Gates:** lint ✅ · typecheck ✅ · **894 pass, 0 fail** · judge calibration **6/6**.

**Queued, in order, once the machine has headroom:** 4 fact packs (~$3) → `pnpm eval` (~$1.40
on top of packs) → `pnpm bakeoff` (~$34, owner-approved). The bake-off is 144 generations over
roughly an hour and is the run most likely to be lost to another OOM kill.

### 2026-09-28 (evening) — 3 of 8 eval fact packs built; two transport defects fixed; stopped on spend

**Built and `ready`:** `history-of-lego` (22 facts, ~1,684 tok), `history-of-video-games`
(20, ~1,696), `sharks` (22, ~1,747). **Still needed for `pnpm eval`:** soccer, volcanoes, bees,
space-race, titanic.

**Spend: $5.18 logged**, plus three failed attempts logged at $0 whose billing is unknown —
two 300s non-streaming attempts and one **50-minute** stream (see 3). True figure is probably
$5–11; the Anthropic console is the only place to see it.

#### Defects found and fixed
1. **Packs landed ~5% over the 2,000 cap and were thrown away.** `factpack.v1` did its size
   arithmetic at 4 chars/token over *content*; the reviewer measures the *whole JSON* (≈90
   chars of keys per fact) at 3.6. New `prompts/factpack.v2.md` gives the real arithmetic,
   targets 20–24 facts, asks for most-important-first. `trimFactPackToBudget` now drops facts
   from the end (floor 12, orphaned sources pruned) before review, so paid-for research is
   salvaged; the cap is unchanged. All three packs since fit without trimming.
2. **Every call over 300s died at exactly 300.0s** despite `timeoutMs: 600_000`: undici's
   default `headersTimeout`, and a non-streaming response sends no headers until done
   (reproduced locally: `HeadersTimeoutError` at 301s; the SDK's `/timed? ?out/` renders it as
   "Request timed out."). `callModel` now streams any call whose `timeoutMs` exceeds 300s.
3. **A stream then had no total limit** — the SDK `timeout` covers headers only — and one
   soccer build ran 2,991s before the connection dropped. `timeoutMs` is now enforced over
   the whole stream, hitting it is **not retried**, and a failed stream logs the usage it had
   reported (a lower bound, flagged in `error`) instead of $0.

**The fact-pack cost estimate is still ~2.4× low.** Before fix 2, only builds that happened to
finish under 300s survived to be measured ($0.63–0.82). The true typical build is ~600s,
~770k input, **~$1.85**. `lib/eval/estimate.ts` (320k input) needs updating; §8's ten chip
packs are ~$18.50, not ~$7.50.

**Gates:** lint ✅ · typecheck ✅ · **901 pass, 0 fail**.

**Owner approved continuing** at ~$1.85/pack (see the continuation below).

### 2026-09-28 (night) — all 8 packs built; the route had no guardrails; eval blocked on credits

**All 8 eval packs `ready`**, 20–24 facts, 1,642–1,747 tokens each. `bees` needed three tries:
one hit the 600s deadline (as designed), one ran through two idle-sleeps on battery (pmset
log: 16:17–16:21 and 16:27–16:45) and lost its connection. Long runs now go under
`caffeinate -i`. Cheaper than feared once measured across all eight: **$0.90–1.90, ~$1.30 mean.**

**Logged spend since 21:00 UTC: $10.29**, plus 7 failed calls logged at $0 — among them a
50-minute stream and a 30-minute one the server may have finished and billed. **The account
then ran out of credits** on the first eval judge call (HTTP 400, "credit balance is too low").
The console is the only place to see the true total.

#### 🔴 Found: `/api/stories/generate` ran with NO guardrails, quota or budget cap
`lib/generate/deps.ts` ships stubs that allow everything so lanes 2/3/6 could land apart, and
says "the merge is a wiring change". The wiring never happened: the route passed no deps, so
production would have run **no L1/L2 input guard, no L4 output review, no daily quota and no
budget cap**. Every test passed, because a stub that allows is indistinguishable from a guard
that allowed. Fixed: `lib/generate/production-deps.ts` adapts `lib/limits` and
`lib/guardrails` onto the seams; the route passes `productionDeps()` to both halves.
`test/unit/generate-route-wiring.test.ts` drives the real route handler and fails if the
wiring is ever removed. **F8 and F15 were marked done without this — their VTs test the
libraries, not the route.** Worth an F10 e2e VT that a refused topic is refused through the UI.

#### Also found and fixed
- **The eval could never have run live.** `lib/eval/pipeline.ts` loads `createEvalPipeline()`
  and nobody wrote it. Now `lib/eval/live-pipeline.ts` (in lib/eval, not lib/generate: the
  request path may not import the harness): a throwaway family per story with the scenario's
  children and starting bible, the real `runGeneration` with lane 6's L4 review, the bible
  update awaited, cost metered per story, family cascade-deleted after (cost rows survive via
  `set null`). `GenerationDeps.writingModel` lets each bake-off contestant write.
- **The eval, bake-off and reliability CLIs never persisted their spend** — a bare
  `MemoryLogSink` replaces the Supabase sink, the same leak fixed for fact packs last session.
  `MeteredLogSink` counts and forwards. Confirmed live: the first `judge_score` rows ever in
  `generation_logs`.
- **Judge rows would have been dropped anyway**: the harness correlates by `eval:<scenario>`,
  which `generation_logs.story_id` (uuid) rejects. The sink now retries without references on a
  malformed or dangling id, keeping the cost.
- Estimates now skip packs already `ready` (`pnpm eval` read $16.31 with every pack built).

**Gates:** lint ✅ · typecheck ✅ · **919 pass, 0 fail**.

#### ⚠️ The real spend: **$58.93**, per the owner's Anthropic console
Every figure above and in earlier entries is an UNDERCOUNT. `generation_logs` held $11.49 at
the end of this session and the entries above sum to roughly $25–35; the console says $58.93.
The ~$24–34 gap is spend this project never recorded: calls made before cost logging worked,
and failed or timed-out calls the server completed and billed while we logged $0 (two 300s
first attempts per early pack build, a 50-minute and a 30-minute stream). A large share of
the $58.93 bought nothing usable. The console is the source of truth; `generation_logs` is
only trustworthy from this session's fixes onward.

**Owner decision (2026-09-28): no further API credits for evals or the bake-off.** The owner
will try the app directly. No live call without explicit approval and a cost figure first.

**Next, if credits are ever added:** `pnpm eval --scenarios=titanic-band-b` as a smoke test
(~$0.66), then `pnpm eval` (~$1.43), then the bake-off — now **$37.71**, above the ~$34 approved,
so it needs a fresh OK.

### 2026-09-29 — section 1: everything verified without spending; the real app works

**Spend: $0.00.** Every check below ran in fixture or mock mode, confirmed from
`generation_logs` (no new cost rows).

The plan's own tests were green for lanes in isolation and never run together, so most of
this session was integration defects - things a parent would have hit in the first minute:

| Found | Effect in the real app | Fixed |
|---|---|---|
| Real `/api/stories`, `/api/stories/:id`, `/api/topics/suggested` never built (UI only ever ran on `/api/mock`) | Library, reader, delete and topic chips all broken | `lib/stories/library.ts` + routes, RLS-scoped; `test/int/library.test.ts` incl. cross-family isolation |
| `.env.local` had placeholder Supabase keys | Every service-role read failed ("Expected 3 parts in JWT") on the new-story form | Real local keys; `lib/env.ts` now rejects unusable keys at boot |
| Guardrail refusals audited to process memory (Supabase sink never installed) | No refusal ever recorded | Installed in `instrumentation.ts`. **Open question for the owner:** if the audit insert fails, the refusal becomes a 500 (lane 6 made that fatal on purpose, so no refusal goes unrecorded); left as designed |
| 24h raw-text purge existed but was never scheduled | Refused text kept forever | `pg_cron` hourly (migration 20260928000001) + a test that it stays scheduled |
| All 8 fact packs labelled with their key | Chips read "history-of-lego" | Labels fixed in the DB; script now passes human labels |
| F11 rate limiter throttled the mock e2e suite; auth guard blocked lane 4's pages; tests contradicted each other | 86 of 118 e2e failing | Mock routes exempt (mock mode only); story URLs need a session even in mock mode, matching F11 |
| `/library` not behind auth; landing page had no Sign in; privacy page failed contrast and lacked the "doesn't use a story" promise | — | Fixed; privacy copy states the 24h retention honestly |
| `pnpm dev` without `LIVE_API=1` cannot make a story, undocumented | Owner's trial would fail | README "Try it yourself" |

**New:** `pnpm test:e2e:real` - sign in, add a child, the form, a refused topic (no model
call, no quota), library, reader, delete, against the real app with `LIVE_API=0`. Its chip
check was proven by re-breaking a label and watching it fail.

**Gates:** lint ✅ · typecheck ✅ · unit+int 938 ✅ · guardrails 29/29 ✅ · schema 6/6 ✅ ·
e2e (mock) 118/118 ✅ · e2e (real) 2/2 ✅.

**Next (owner):** try the app per README. Writing model is still the Sonnet 5 placeholder.

### 2026-09-29 — Supabase security audit

**Spend: $0.00.** Every finding below was attacked through the public API before and/or
after the fix; `test/int/security-hardening.test.ts` keeps them closed.

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | 🔴 Critical | Every local Supabase port (Postgres `postgres`/`postgres`, Studio, the mailbox, the API with the public demo keys) and the Next dev server listened on all interfaces, macOS firewall off: **anyone on the same Wi-Fi could read/write the whole DB or sign in as anyone** | Colima forwarded guest `0.0.0.0` → host `0.0.0.0`; `~/.colima/_lima/_config/override.yaml` now forwards to `127.0.0.1`. `pnpm dev`/`start` bind `127.0.0.1`. Verified closed on the LAN IP |
| 2 | 🟠 High | Email confirmations off with password sign-up enabled: anyone could sign up with **any** email + a password and get a session without owning the inbox | `enable_confirmations = true`. Magic-link round trip re-verified |
| 3 | 🟠 High | Signed-in users could INSERT/UPDATE `stories`, `series`, `story_bibles` directly via REST. The bible is pasted into every prompt: an unbounded bible = unbounded cost per story, unseen by guardrails | Policies dropped, grants revoked; the pipeline writes with the service role. SELECT kept; stories DELETE kept (F9) |
| 4 | 🟡 Medium | Child likes capped at 10 but not in length: same prompt-cost route | `children_likes_items_check` (1–40 chars, matches `ChildLike`) |
| 5 | 🟡 Medium | `anon` held every privilege on every table, incl. TRUNCATE (not covered by RLS) | All revoked from anon (+ default privileges); TRUNCATE/TRIGGER/REFERENCES revoked from authenticated |
| 6 | 🟡 Medium | `purge_guardrail_raw_text()` is SECURITY DEFINER and callable by anyone | EXECUTE revoked from public/anon/authenticated (pg_cron and service role still run it) |
| 7 | 🟢 Low | `owned_family_ids()` (used by every RLS policy) and `set_updated_at()` had a mutable `search_path` | Pinned |

Checked and fine: RLS on all 9 tables with ownership-scoped policies; admin `v_*` views are
`security_invoker` and not granted to clients; service-role key absent from the browser
bundle; no storage buckets; extensions outside `public`.

**Not fixable locally - for the production project:** its own JWT secret and DB password
(the local ones are public demo values, safe only because they are now localhost-only);
Supabase Security Advisor clean; leaked-password protection; custom SMTP; auth rate limits;
SSL enforcement and network restrictions; MFA on the Supabase account; PITR backups.
**Owner action:** turn the macOS firewall on (System Settings → Network → Firewall).

Also: library series titles are now oldest-child-first (uuid order flipped them randomly).

**Gates:** lint ✅ · typecheck ✅ · unit+int 945 ✅ · e2e mock 118 ✅ · e2e real 4 ✅.

### 2026-09-29 — the quality system: one rubric for the writer, the reviewers and the code

**Owner's brief:** the rewrites are a system problem; improve the first draft so rewrites drop;
keep the writer's thinking; fix the format failures; decide the scary limit. **Spend: $0.00** —
designed from the evidence already in hand, verified in fixture mode. Live before/after
measurement awaits approval (below).

**The evidence** (`test/fixtures/stories/first-real-story-volcanoes.json`): every first draft
was sent back and every rewrite failed too, because three parties worked to three rulebooks —
the writer was asked for "big kid" hooks and given no sentence numbers; the quality reviewer
had its own band table, saw only the youngest age and marked the hooks and the True Facts list
down; the two reviewers defined the 0–3 scary scale differently; and the code's band-A limit of
0 rejected the one suspense line — *"is it gonna erupt?" / "Nope!"* — and would have rejected
the owner's own band-A reference (a great white at the submarine window). Measured against the
references, the real gap was sentence length: **10.4%** of the story's sentences over 20 words
vs **2.7–3.4%** in the references (means 8.9 vs 6.9–7.9).

**The design** (DECISIONS #127–#135):
1. **One rubric** — `config/bands.json`, rendered by `lib/bands.ts` into `master.v2`,
   `quality-review.v2` and `guardrail.output-review.v2` via `{{band_rubric}}` /
   `{{suspense_scale}}`; `test/unit/bands.test.ts` fails if any of the three drifts.
   Sentence numbers (calibrated on the references, with headroom), a big-word budget, the
   mixed-age rule, one suspense scale, and how to word the True Facts list.
2. **Code measures what can be measured** — new deterministic checks `sentence_length` and
   `true_fact_not_in_story`; the reviewer is handed the measured numbers and told not to judge
   them. Band A scary limit 1 (owner's call, delegated).
3. **The writer checks itself against the gate** before answering (master.v2 §10), using
   the thinking the owner wants kept.
4. **Format can no longer fail** — structured outputs on the write and rewrite calls, with a
   fallback if a model rejects the format; the schema's length limits are stated to the writer
   (they never were); what a schema cannot express is fixed locally and for free
   (`lib/generate/normalize.ts`), never touching prose. Writer cap 32k tokens; rewrite streams.
5. **It is measurable** — `quality.first_attempt` saves why draft 1 was sent back;
   `v_first_draft_health` reports rewrite and repair rates per day. Baseline: **1/1 rewritten,
   1/1 repaired**, $0.30 per story.
6. `PROMPT_PIN_MASTER=1` runs or rolls back to v1 without a code change.

**Cost estimate corrected:** the writer's thinking (~11k output tokens/story, measured) was
never counted; a story is ~$0.17 without a rewrite, not $0.05–0.07. `pnpm eval` now estimates
$2.36 with packs built.

**Gates:** lint ✅ · typecheck ✅ · unit+int **981** ✅ · guardrails 29/29, recall 47/47, FP 0
(before and after, unchanged) ✅ · e2e mock 118 ✅ · e2e real 4 ✅.

**Awaiting owner approval (CLAUDE.md rule 5, master prompt changed):** before/after
`pnpm eval` — v1 pinned (~$3.4, rewrites included) and v2 (~$2.4) — reporting rewrite rate,
repair count, judge mean and cost per story. **≈ $6 total.**

### 2026-09-29 (later) — latency: the 9-minute fact-pack build, and a fully briefed rewrite

The owner typed "why we sleep" and waited 13½ minutes. 9 of them were the fact-pack build:
one call running 5 searches in sequence, re-reading every result on every turn (770k input
tokens) and narrating between them (21k output) — $0.99. **Redesigned (DECISIONS #137):** four
parallel single-search calls at low effort, then one small no-tools write with the format
enforced. Projected 1–2 min and ~$0.45; the first live build measures it. Accuracy unchanged:
every fact still comes from a page a search returned.

Under the new rubric, that story's first draft passed everything but was **22 words short**;
the rewrite (never told about two unexplained terms, because a failed free check skipped the
review) was flagged on them. Two fixes: the writer now gets a per-chapter word budget aimed
high (DECISIONS #136), and on attempt 1 the reviews run regardless so the one rewrite hears
everything (owner-approved, DECISIONS #138).

**Gates:** lint ✅ · typecheck ✅ · unit+int **989** ✅ · guardrails 29/29 ✅ · e2e real 4 ✅.
Spend: $0.00. Still owed to the owner: the first live pack build's timing, and the ~$6
before/after eval once the latency work is measured.

### 2026-09-29 (night) — fact packs from knowledge; research only as a fallback

Owner decision (DECISIONS #139): a children's story does not need a web source behind every
fact. A pack is now written from the model's own knowledge in one no-tools call (~30 s, a few
cents); the model reports `coverage`, and only `partial`/`unknown` (or fewer than 12 facts)
falls through to the parallel research built earlier today (#137). Sources are optional in the
schema; the review still checks counts, ages, safety notes and any cited source.
`pnpm eval` estimate with packs built: $2.36. Unit+int **991** ✅.

### 2026-09-29 (late) — fact cards while the writer thinks (DECISIONS #140)

The third real story went straight through the gate in 3.0 min for $0.22 (fact pack from
knowledge in 27 s; the writer 146 s, mostly reasoning). Owner chose "Did you know?" cards to
fill the wait: a `facts` event before the writer starts; a named warm-up card, then big fact
cards addressed to each child in turn, auto-advancing every 12 s, tap or → for the next; the
reader takes over when the title arrives. Mock scenario `!thinking` holds the stream so e2e can
see it. **Gates:** lint ✅ · typecheck ✅ · unit+int 995 ✅ · e2e mock **124** ✅ · e2e real 4 ✅.

### 2026-09-30 — owner exemption from the daily limit; tic-tac-toe replaces the fact cards

`OWNER_USER_ID`'s family is unlimited (counted, never blocked; budget cap still applies -
DECISIONS #141). The fact cards did not land with the owner; tic-tac-toe by name replaces them
(#142): on screen from the first instant, house opponent for a lone child, bench rotation for
three, gone when the title arrives. **Gates:** lint ✅ · typecheck ✅ · unit+int 1008 ✅ ·
e2e mock 124 ✅ · e2e real 4 ✅.

### 2026-09-30 — reading on a phone (DECISIONS #143–#147)

Screen wake lock while a story is open; installable (manifest, generated icons, iOS
full-screen, safe-area viewport); saved stories read offline via a small service worker
(production builds); a Night theme; swipe to turn chapters with bigger chapter-bar targets.
Each has an e2e test on desktop and phone (the wake lock and offline tests stub or use the real
browser APIs). **Gates:** lint ✅ · typecheck ✅ · unit+int 1013 ✅ · e2e mock **132** ✅ ·
e2e real 4 ✅.

### 2026-10-18 — harmless phrases allowed in stories (issue #64, DECISIONS #206)

Owner-approved: "water pistol", "glue gun", "blew a kiss" and their variants no longer fail
the output blocklist. A real pistol or gun, and a kiss blown *to someone*, are still caught.

### 2026-10-18 — #40 review follow-ups (issue #61, DECISIONS #205)

Rule 10's free check catches a child stroking a "soft" or hugging a "cuddly" wild animal; a
safety review with a retired rule-7 report and a soft concern stays unsafe; the rule-12
constants sit below the comment that describes them. **Gates:** lint ✅ · typecheck ✅ ·
unit+int 1340 ✅ · guardrails 32 ✅ · e2e mock 196 ✅ · e2e real 6 ✅.

### 2026-11-04 — a streamed story is fixed in place, not swapped (issue #85, DECISIONS #215)

A first draft that failed the gate was fully rewritten and arrived with a new title and new
chapters while the parent was reading it. Now the writer edits only the failing sentences
(find/replace, title and headings untouchable, at most half the text over two rounds) and the
whole gate runs again; a story that still fails is rewritten exactly as before. Live eval
(32 stories, $11.84): stories replaced after streaming 2/32 (was 16–20/32), mean 4.12 (10-23 A
4.15, B 3.94, #82 3.82), lowest 3.70, 0 DQs, total time median 215s (was 257–287s).
**Gates:** lint ✅ · typecheck ✅ · unit+int 1488 ✅ · guardrails 32 ✅ · e2e mock 198 ✅ · e2e real 6 ✅.

### 2026-10-31 — a story keeps streaming after the phone locks (issue #82, DECISIONS #214)

On the owner's Pixel a locked phone said "We lost the connection", though the story was fine.
Now the server keeps the story so far, and a page that loses its stream reads it back and
carries on: the chapters keep appearing where they stopped, there is no message, and the
story ends on the same page. If the story finished while the phone was locked, it is there,
finished. The migration (`generation_progress`) is applied to production by hand after merge
(DEPLOY.md); until then the page does what it did before.


### 2026-11-15 — a thankful question while the story is written (issue #112, DECISIONS #223)

The waiting screen asks the children by name what they are thankful for today, and the
grown-up 40 seconds later. Nothing to tap or type, nothing stored, no model call; the words
are in `config/waiting.json`. VTs: `test/unit/waiting-thankful.test.ts` (VT-TH4),
`test/e2e/new-story.spec.ts` (VT-TH1-3).

### 2026-11-15 — a second admin account (issue #110, DECISIONS #222)

`ADMIN_USER_IDS` (comma-separated user ids) lets more accounts open `/admin` and approve the
waitlist, besides `OWNER_USER_ID`. Admin pages only: the unlimited daily quota stays with the
owner. Unset adds nobody; non-admins still get a 404. VTs: `test/unit/admin-gate.test.ts`,
`test/unit/env.test.ts` (#110 block).

### 2026-11-13 — the approval (invite) email redesigned (DECISIONS #221)

Owner-approved design for the "your place is ready" email: night-green hero with one gold
"Start tonight’s story" button, a labelled sample page with its true fact, the three steps,
four promises. New `lib/email/invite-layout.ts`; `inviteMail()` uses it; copy in
`EMAIL.invite`. 6 new unit tests in `test/unit/email.test.ts`; the real e2e's invite check
follows the new lead. **Gates:** lint ✅ · typecheck ✅ · unit+int 1369 ✅ · guardrails 32 ✅ ·
e2e mock and real run in CI (no local Supabase in this session).

### 2026-11-13 — story costs count the writing calls (issue #104, DECISIONS #220)

**Delivered**
- /admin's cost per story and per family now include the writing, review and rewrite calls.
  They were logged before the story row existed and lost their family and story; the sink now
  keeps the family and links the story once it is saved (`lib/costs/sink.ts`, `linkStory`).
  Rows written before this fix are unchanged.
- Tests: VT-SC1, VT-SC2 (`test/int/cost-logging.test.ts`), VT-SC3, VT-SC4
  (`test/int/pipeline.test.ts`).

### 2026-11-12 — sign-in links on lastten.org (issue #101, DECISIONS #219)

**Delivered**
- The sign-in email links to `lastten.org/auth/link?token_hash=…`, which hands on to Supabase's
  check; the link still only works in the browser that asked (owner decision). The page a
  parent started from is remembered in a cookie (`lib/auth/next.ts`). A used or expired link
  says so on the login page.
- Tests: VT-L1 (`test/unit/email.test.ts`), VT-L2 (`test/unit/auth-next.test.ts`), VT-L3..L6
  (`test/e2e-real/sign-in.spec.ts`), VT-L7 (the waitlist sign-up e2e on the new link).

### 2026-11-10 — emails in The Last Ten's design (issue #98, DECISIONS #218)

**Delivered**
- The waitlist confirmation, the "your place is ready" invite and Supabase's sign-in link are
  HTML emails in the site's design: cream page, green, serif headline with its italic word, one
  large button, the project's own words below it, the ten moons and the tagline. Each still has
  a text part (the sign-in mail is Supabase's, HTML only). Layout `lib/email/layout.ts`, words in
  `EMAIL` (`lib/landing/copy.ts`, held to the landing-copy rules), moons `public/email/moons.png`.
- Sign-in templates `supabase/templates/*.html`, generated by `scripts/email-templates.ts`;
  production gets them by `supabase config push` (DEPLOY.md).
- Tests: VT-E1..E3 (`test/unit/email.test.ts`), VT-E4 (landing-copy rules), VT-E5 (e2e-real:
  the button in the received email opens the confirm page; the sign-in mail is the designed one).

### 2026-11-10 — waitlist double opt-in (issue #95, DECISIONS #217)

**Delivered**
- Joining emails a "Confirm your place" link (one per address per 24 h); `/waitlist/confirm` has a
  button that confirms; only confirmed addresses appear at `/admin/waitlist`, which counts the rest.
  Unconfirmed rows are deleted after 7 days. Migration `20261110000001_waitlist_confirm.sql`
  (additive; existing rows marked confirmed).
- Tests: VT-W9 (unit), VT-W10..W12 (`test/int/waitlist-confirm.test.ts`), VT-W13 (e2e-real).

### 2026-11-09 — lastten.org opens as a coming-soon page with an approved waitlist (issue #92, DECISIONS #216)

Signed-out visitors see a coming-soon page in the site's own type and moons. It carries the owner's two messages: the last ten minutes of the day turned into something parent and child both love, and, with no encyclopedia on the shelf, the bedtime story as the place to learn about anything. It has one action, Join the waitlist. The homepage is kept at `/about`, and `WAITLIST_ENABLED=false` brings it back at `/`. The owner approves at `/admin/waitlist`, which sends a "your place is ready" email when SMTP is set. The browser still asks Supabase for the link, which now reaches only existing accounts. Accounts are created only by `POST /api/auth/prepare`, for approved addresses, because Supabase's own sign-up is off. In the `[auth]` section, not `[auth.email]`, where `false` turns off email sign-in for everyone. The two public entry routes are rate-limited in their own bucket. The privacy page names what the waitlist keeps. **Gates:** lint ✅ · typecheck ✅ · unit+int 1512 ✅ · schema 7 ✅ · guardrails 32 ✅ · e2e mock 198 ✅ · e2e real 9 ✅.
### 2026-10-31 — the writer streams its thinking summary in production (issue #80, DECISIONS #213)

The owner turned it on after the #78 evals: the writer's stream no longer sits silent for up
to 3 minutes while it thinks (longest silence 8.7 s against 180 s), at the same cost. Parents
see nothing new. The eval now runs the same; `--thinking-display=omitted` measures the old way.
Production read the same day: 7 of 7 accepted stories saved since 10-20; one rewrite dropped
on 10-28 and was recovered by the retry.

### 2026-10-22 — every dropped stream says who closed it (issue #78, DECISIONS #212)

Understudy saw our cut streams as "client disconnected"; we saw `terminated`. Every live call
now records what came over the wire (bytes, SSE events with pings, the longest silence, the
gateway's ids), and a failed one says who ended it (`peer_reset`, `peer_end`, `own_abort`, ...)
in its log row. A stream that ends with no message is now a drop, written again like a cut
one: on 10-22 one lost a story. The writer's thinking summary (`display: "summarized"`; Sonnet 5
hides it by default, so the stream is silent while it thinks) can be switched on in the eval
only; production is unchanged until the owner decides. The 19 cuts in the 10-19/20 report were
not laptop sleep: the laptop was awake for every one.

Evals (2026-10-23, both via the gateway, same calibration): **A**, display as today
(`eval-2026-10-23-2.json`): 32/32, mean 4.15, 0 disqualified, first chapter median 98.2 s,
$12.37. **B**, thinking summary on (`eval-2026-10-23.json`): 32/32, mean 3.94, 1 disqualified
(guardrail breach), first chapter 104.3 s, $14.32. No drop in either (0 failed rows of 561
calls). The summary ends the silence: the writer's longest quiet stretch per call, median
78 s in A (up to 180 s) against 5.9 s in B (at most 8.7 s). In A, 26 of 48 silences end on an
exact multiple of 30 s (60.0, 90.0, 180.0 s): a timer in the path, not the model. Turning the
summary on in production is the owner's decision.

### 2026-10-21 — every model call has its own Understudy workload (issue #76, DECISIONS #211)

Understudy saw all our calls as one pile under its default workload. Each call now names its
workload (15: one per call purpose, plus the continuation after a drop and the shorter retry), so the writer's drops
and latency can be read apart from the helpers'. A reply from another model than the one asked
for is stopped at its headers and never shown or used. Evals stay in the `rehearsal` project; production's project is the owner's.

### 2026-10-19 — a write dropped after chapters were shown is finished, not lost (issue #74, DECISIONS #210)

The #73 eval recovered 5 of 7 drops. The 2 it lost were cut after chapter 1 was on the page,
where writing the story again would contradict it. Now the whole chapters stay, the one cut
partway is cleared ("Still writing the rest of your story…" holds its place) and the writer
is asked for the rest of the same story (prompts/continue.v1). Retries are bounded as in #72.
The owner's decisions are on #74. The forced-drop eval (`--force-drop-after=1`) is in the PR.

Forced-drop eval (2026-10-21, every first write cut after chapter 1): 32/32 delivered, mean
4.15, 0 disqualified (2026-10-20: 30/32, 3.90; 2026-10-17: 32/32, 4.02). Nine stories went out
as the continued draft itself (mean 4.32). Three files: the main run, where the laptop slept
with the lid closed and the last 6 stories died on dead connections (`-2` re-ran them awake),
and `-3`, space-race band D again after its continuation died on the gateway's
`upstream_response_error` event, which `streamModel` now counts as a drop. $16.45 in all.

### 2026-10-19 — a dropped connection no longer loses a story (issue #72, DECISIONS #209)

In the 10-19 live eval, the gateway cut 12 of 67 writing calls before any text arrived, and 3
stories were lost (dinosaurs C, space race C, volcanoes B). A rewrite that never arrives now
falls back to attempt 1's story: flagged, or down the mend/cut ladder if it holds a breach.
A drop is retried up to 3 times while time allows. **Drop bench** (the 9 runs that dropped on
10-19, from fixtures, free): **6/9 → 9/9** saved. The live eval before/after is in the PR.

### 2026-10-19 — a retry near the deadline keeps time to write (DECISIONS #208)

`RETRY_MIN_MS` follows `AFTER_WRITE_MS` (+90 s): 150 → 180 s, from the #63 review.

### 2026-10-18 — the mend ladder places every flagged line (issue #66, DECISIONS #207)

`pnpm mend-bench` (free): 39 captured stories with hard violations. Violations placed 46/52 →
**54/54**; stories a cut clears 32/39 → **39/39**; scanner hits cleared 11/13 → **13/13**.
**Gates:** lint ✅ · typecheck ✅ · unit+int 1349 ✅ · guardrails 32 ✅ · e2e mock 196 ✅ ·
e2e real 6 ✅. The 32-story live eval to confirm is waiting for the owner's OK (~$15).

### 2026-10-17 — a dropped connection never loses a story (issue #59, DECISIONS #204)

Owner report: on a phone, generation "always errors out" with "We lost the connection, but your story is still being made…". Production 14–17 Oct: 7 accepted requests, 5 saved, 2 discarded (rule 7, retired by #40); the volcano story was saved 6½ minutes after the request, 3½ minutes after the page gave up on it. The page now asks how its own request ended (new `generation_requests` table, `GET /api/stories/generate/{id}`) and opens the story when it is saved, or says at once that it could not be made and was free. The table and a `[generate] outcome=` log line make the SLA (accepted requests that end in a saved story, target 99%) measurable. No model calls, no prompt or schema changes, no spend.

### 2026-10-08 — prompt first, guardrails as the backstop (DECISIONS #187–#194)

Owner: retire hard rule 7 (characters from films and games are fine; the books are for
personal use), tighten rule 10 (wild animals are watched, never touched), and "hill climb
towards 0 rewrites because our system is better up front". Rule 7 is gone from the scanner,
the L4 reviewer (`guardrail.output-review.v4`) and the judge (`judge.v3`); a story with a
franchise character carries the personal-use notice, asked for or not. Writer: master v4 then
v5, plus `fact-pack-note.v1` beside the pack, no `kid_safe: false` or too-old facts shown,
length aim at the top of the range. Quality reviewer v3 stops failing what is not a fault.
Two free gate checks added: rule 12 names our machinery (story bible, fact pack, `[f12]`),
rule 10 catches wild-animal touching and secrets from grown-ups - which the L4 reviewer was
found to miss in whole stories (both prompt versions, replayed live). The eval now reports
**first drafts untouched**.

| run | writer | first drafts untouched | mean (scored) | lowest | DQ | cost |
|---|---|---|---|---|---|---|
| 6-7 Oct baseline | master v3 | 0 / 12 | 4.15 (4) | 4.10 | 0 | - |
| 8 Oct #1 | master v4 | 1 / 8 | 3.97 (8) | 3.00 | 0 | $4.82 |
| 8 Oct #2 | v5 + quality-review v3 | 1 / 8 | 3.79 (8) | 1.00 | 1 (meta leak) | $3.71 |
| 8 Oct #3 | + note, filters, length | (network failed 6 of 8) | - | - | 2 (rule 10) | $0.70 |
| 8 Oct #3 re-run | + rule-10 check | **2 / 7** | **4.08** (7) | **3.90** | 0 | $3.49 |

The re-run's eighth scenario (titanic) did not run: the API credit ran out. Rewrites that
remain are mostly the quality reviewer (Haiku 4.5) still failing words the story explained
or that are not big words, and pack words (extinct, nectar, seismograph) in band A.

### 2026-10-14 — a first write cut off before any chapter is written again (issue #52, DECISIONS #195)

If the connection drops while the story is still being thought up, before any chapter is on
the page, the writing starts again once instead of failing. VT-W1 in
`test/unit/callmodel-drop-real-sdk.test.ts` (real SDK), VT-W2-VT-W5 in `test/int/pipeline.test.ts`.

### 2026-10-14 — the eval estimate counts rewrites (DECISIONS #196)

`pnpm eval --dry-run` now prints $13.64 for the 32-story eval (calibration reused) against a
measured $14.15; it printed $7.88. A rewrite is priced with its measured extra 3,600 output tokens. VT-E1-VT-E2 in `test/unit/eval-estimate.test.ts`.

### 2026-10-14 — the golden set grows to 32, train/test halves (issue #48, DECISIONS #185)

`pnpm eval` now runs 32 scenarios (F13's eight plus 24), each in a fixed train or test half, so
hill-climbing can keep a change only when both halves improve and can see a +/-0.2 quality or
20% latency move above noise. VT-S1-VT-S5 in `test/unit/eval-scenarios.test.ts`. Dry-run
estimate $7.88 a run. Two live baselines (owner-approved, ~$33) measure the per-story noise.
### 2026-10-14 — a dropped stream is tried once more (issue #50, DECISIONS #186)

`callModel()` retries a stream the gateway cuts off partway, once, and never past the request
deadline; a caller abort is no longer retried. VT-R1-VT-R5 in
`test/unit/callmodel-transport.test.ts`.

### 2026-10-16 — writer prompt master v6: the children steer, nothing beyond the pack (issue #58, DECISIONS #203)

Owner approved ~$26.50 for the writer hill-climb; $26.31 spent at list ($11.37 bench, $14.94
eval). Three candidates on the train half, scored by the shipped reviewer and by the strict G:
v6 won on clean first drafts (deterministic checks pass and reviewer v4 passes) at 62% against
v5's 46%, and held on the untouched test half (63% against 35%; G 38% against 11%). v7 (numbers
as worded, more words to explain) and v8 (blocked words named) lost ground on banned words and
short stories and are kept in `eval/review-bench/candidates/`. The 32-story eval (rule 5):
mean 4.02 against v5's 3.89 (+0.13, above the ±0.10 noise), first drafts untouched 14/32
against 4/30, disqualified 2 against 2 (titanic-band-b rules 2 and 3, space-race-band-b rule 10,
both safety-review discards after the rewrite). Still FAIL on the lowest-story and
disqualification criteria. Time to first chapter median 118.7 s: the v5 run's 79.5 s was the
fast outlier, the two 2026-10-14 baseline runs took 110 s and 120 s; total median 296 s
against 260-333 s. No latency change.

### 2026-10-15 — the quality reviewer moves to Claude Haiku 5.5 (issue #58, DECISIONS #200–#202)

Owner approved: the F7 quality review runs on Haiku 5.5 with thinking (`quality_reviewer` role,
prompt v4); the safety review and other helper steps stay on Haiku 4.5. On the bench: 0 format
failures in 1,232 reviews, 64-83% agreement with the labels on train against 31-56%, 68% on test.
A review takes ~10 s (p95 ~30 s) instead of 2.5 s, after the chapters have streamed, so the gate
now runs both reviews together and the time kept after a write is 90 s. Each story's expected
cost falls $0.0047 at list price. The bench now scores the writer too (first drafts the reviewer
passes, failures by judgement, deterministic checks): master v5's baseline is 52% of reviews
passing v4, 16% passing the strict G, failing mostly on children who only watch and on facts.
That is the writer hill-climb that comes next.

### 2026-10-15 — the quality reviewer gets its own bench (issue #58, DECISIONS #197–#199)

`pnpm review-bench`: 32 first drafts frozen at the gate ($5.68), hand-labelled, scored per
reviewer prompt for ~$0.40 a half (train to tune, test to check). Ships `quality-review.v4`
(reasons ≤150 characters; an omitted pack fact is not a failure): train wrong fails 10 -> 6
of 15, test catches 21 -> 27 of 30. The eval keeps each first draft; a review that fails
validation says why. Finding: the reviewer is near chance against the labels, and most
drafts really fail, mostly on children who only watch (#199). Spend $9.07 of ~$10 approved.

### 2026-10-13 — latency in the eval (issue #46, DECISIONS #184)

`pnpm eval` now reports time to first chapter (the number to hill-climb), total time and
where the time went by step, with median/p95 and a comparison against the last run that
flags any story 20% slower or faster. Report-only: latency never fails the eval. VT-L1-VT-L7
in `test/int/eval-harness.test.ts`. The next live `pnpm eval` is the latency baseline.

### 2026-10-13 — a child's name is optional (issue #43, DECISIONS #183)

Leave a child's name blank and we choose one from a fixed list, save it, and say so; never a
sibling's name, always editable. VT-A1-A5 in `test/int/children-api.test.ts`,
`test/unit/child-names.test.ts` and `test/e2e/children.spec.ts`. Gates: lint ✅ · typecheck ✅ · unit+int **1289** ✅ ·
guardrails 32 ✅ · e2e mock 194 ✅ · e2e real 6 ✅.

### 2026-10-13 — the same Claude models through Understudy (issue #41, DECISIONS #182)

`callModel()` streams every live call, so the app can reach Claude through the Understudy
gateway by setting `ANTHROPIC_BASE_URL` - same models, prompts, tokens and cost. VT-1-VT-5 in
`test/unit/callmodel-transport.test.ts`. Production cuts over by environment (DEPLOY.md), owner's decision; the owner set
`ANTHROPIC_BASE_URL` and an Understudy key (`storytime-production`) in Vercel production on 2026-10-13.
Gates: lint ✅ · typecheck ✅ · unit+int **1237** ✅ · guardrails 32 ✅ · e2e mock 192 ✅ · e2e real 6 ✅;
live L2 corpus through the gateway 8/8 ✅ (168 Haiku calls, ~$0.40).


### 2026-10-07 — every parent gets a book: rung 3 (issue #32, DECISIONS #179)

An unusable first write is retried once, one length tier shorter, not streamed, and that
story is saved with its real length; the reader takes the finished story's title from
`done`. VT-D4 in `test/int/pipeline.test.ts`. Gates: lint ✅ · typecheck ✅ · unit+int **1219** ✅
· guardrails 32 ✅ · e2e mock 190 ✅ · e2e real 6 ✅.

### 2026-10-06 — every parent gets a book: rungs 0–2 (issue #32, DECISIONS #176–#178)

Owner's metric: every customer gets a book, every time, without much latency. Issue #32 is
the ladder (never discard; degrade). Rung 0: the writer's cap 32k → 64k, with the story's
own size a named bound - a 15-minute band-C story had hit the cap twice in one day.
Rungs 1–2: a hard-rule breach is mended by one helper call (only the offending sentences;
`prompts/mend.v1.md`) and the gate runs again; a breach that survives is cut and the story
ships flagged; mending also replaces the full rewrite when attempt 1 failed only on hard
rules (decided from the result's structure). VT-D2/VT-D3 in `test/int/pipeline.test.ts`; 15 unit
tests in `test/unit/mend.test.ts`, 4 in `test/unit/delivery-routing.test.ts`. The route's
`maxDuration` is 660 s (one write at the cap plus a minute).
Eval, 6 Oct: 7 of 8 stories written, raw mean 4.11 (was 4.00); three disqualified (rule 7
in video games, rule 10 in sharks, a truncated 15-minute story) - the three cases the ladder
is for. Remaining rungs: 3 (shorter retry), 4 (fallback writer, owner's pick), 5 (shelf
story), the `delivered / requested` metric in eval and dashboard.

**Gates:** lint ✅ · typecheck ✅ · unit+int **1216** ✅ · guardrails 32 ✅ · schema 6 ✅ ·
e2e mock 190 ✅ · e2e real 6 ✅.
### 2026-10-06 — a rejected fact pack is not forever (issue #28, DECISIONS #171–#173)

The first new topic after launch died in the fact-pack review: a knowledge-written pack
(#139) was rejected for having no sources, and a `rejected` row was final. Three changes:
the reviewer (`factpack-review.v2`) never faults a pack for sources it was told not to have;
a rejected knowledge pack is researched (with sources) before the topic is rejected; a
rejection expires (a day, then a week, then final) and the next request rebuilds, one build
at a time. `/code-review` found two cost holes (an outage during the retry; an unwritable
topic re-researched daily) - both closed.
VT-FP1–FP4 in `test/int/factpack.test.ts` and `test/unit/factpack-review-prompt.test.ts`.
**Live (VT-FP5):** `how-animals-climb-walls`, rejected on 2026-10-02, rebuilt through the
expiry path from knowledge, accepted at 4.5 with 22 facts - **$0.034**, 32 s.

**Gates:** lint ✅ · typecheck ✅ · unit+int **1189** ✅ · guardrails 32 ✅ · e2e mock 190 ✅ · e2e real 6 ✅.

### 2026-10-02 — a character the parent asks for (issue #27, DECISIONS #160–#167)

Owner decision: loosen "no branded characters" - a character the parent names in the topic
is written in, as a companion, with a notice on the reader. Classifier v2 (`allow_with_care`
/ `commercial_ip_character`, names in `requested_characters`, integer age always - the root
of #24), master v3 rule 7 + `prompts/character-rules.v1.md` sent only with those requests
(the cached block is at its 5,000-token ceiling: 4,994), output-review v3, L3 exempts exactly
the requested names, normalize v2 keys the real subject. `stories.content_notice` (migration
`20261002000001`) -> `meta` event -> reader (`role="note"`, hidden in Read together).

**Live (owner approved ~$7; spent ≈ $6.86):** L2 corpus re-recorded twice ($0.78; the second for a data-block tag the review added to the cached prompt) - refuse recall
**100% (134/134)**, allow false-refusal **1.2% (1/85)** (both unchanged), care agreement
91.7% (was 90.0%), **requested characters 10/10, then 9/10** allowed with names (the
subject-less "Mario and Luigi visit our house for dinner" split between recordings; VT-C1
allows that one miss), 8 new "character carrying refused content" entries all refused, and **0** refusals needed the null-age patch
(was 29). Normalize fixtures re-recorded (~$0.02). One real borrowed-character story
("Elsa takes Milo and Juno to meet the sharks"): passed the gate first time, 781 words, 233 s,
**$0.31**, Elsa as companion, no Olaf, no song, the children ask the questions.

**F13 eval, rule 5:** the "before" run (master v2 pinned) cost **$5.62 against a $2.36
estimate** (calibration made 18 judge calls not 10; three stories paid for rewrites) and
**FAILS on its own**: mean 3.28 (need 4), two stories discarded by the gate (video-games,
titanic). The "after" run was stopped before its first call to stay inside the approval;
it is the owner's call (≈ $5.6 more). `eval/results/eval-2026-10-02.json` is the baseline.
Found on the way: a rejected fact pack is permanent and the reviewer penalises knowledge
packs for having no sources (issue #28).

`/code-review` found a borrowed character leaking into the Story Bible and the classifier's
care notes outliving a dropped name (both fixed, #168–#170); the reviewer agent tightened
the name matching twice (whole words, the distinguishing word first, names to L4 as data).

**Gates:** lint ✅ · typecheck ✅ · unit+int **1180** ✅ · guardrails 32 ✅ · schema 6 ✅ ·
e2e mock **190** ✅ · e2e real 6 ✅.

### 2026-10-01 — calm bedtime redesign, PR 3 of 3: library + reader (issue #17, DECISIONS #157)

Library rows with text covers and Continue/Read again; reader restyled (title page, larger
prose, drop cap, moon-phase chapter bar), theme and story actions behind menus, "Read
together". VT-R7/R8 in `test/e2e/library-reader.spec.ts`, VT-R9 in `a11y.spec.ts` (night
theme, menus, 44px targets); mock e2e 178, real e2e 6, unit 1096. With this the redesign in
#17 is complete; deployment is #18.
### 2026-10-01 — first production deployment (issue #18, DECISIONS #158)

Live at https://storytime-rose.vercel.app, with `lastten.org` and `www.lastten.org` attached
to the Vercel project and waiting on DNS. Hosted Supabase: 11 migrations applied, schema/RLS
test 6/6 against production, auth site URL and redirects set. Checked from outside: landing
200, six security headers, protected pages redirect to sign-in, API 401 signed out, no font
requests to Google. New stories are **paused** (placeholder key) until the owner sets the
production Anthropic key. `DEPLOY.md` is the runbook and the list of what remains.

### 2026-10-01 — calm bedtime redesign, PR 2 of 3: creator + calm waiting (issue #17, DECISIONS #155–#156)

The creator is now the signed-in home page and the dashboard as well as `/new`; heroes by
name with a selector dialog, three ideas, Story options disclosure, one action. The waiting
state is the moon; tic-tac-toe is gone. The creator opens from server-read data and makes no
API request until the parent acts. VT-R4/R5/R6 in `test/e2e/new-story.spec.ts`, a11y scans of
the selector, options and waiting screen, 44px targets; mock e2e 166, real e2e 6, unit 1092.

### 2026-10-01 — calm bedtime redesign, PR 1 of 3: foundation + landing (issue #17, DECISIONS #152–#154)

Design tokens re-valued to the paper/evergreen palette across all four themes, Newsreader and
Inter self-hosted, a quiet header and footer, and the lastten.org landing page at `/`.
VT-R1 (`test/e2e/landing.spec.ts`), VT-R2 (a11y in light and dark, five widths, 44px targets)
and VT-R3 (`test/unit/landing-copy.test.ts`) pass; mock e2e 152, unit/int 1098. Still to come:
PR 2 (creator on the home page, calm waiting state) and PR 3 (library and reader). Deployment
is issue #18.

### 2026-09-30 — automated PR review and merge (issue #13, DECISIONS #151)

A Claude reviewer on the owner's subscription reviews every PR from `main`'s copy of the
rules; `scripts/pr-decide.ts` (VT-AR1) makes the merge decision as a required check;
owner-only paths and `needs_human` wait for the `owner-approved` label. VT-AR2 pins the
workflow's safety properties. The owner's two one-time steps: `claude setup-token` into the
`CLAUDE_CODE_OAUTH_TOKEN` secret, and the last manual merge. Repo settings this depends on
(set 2026-09-30 via `gh api`/`gh repo edit`): Actions may approve PRs
(`can_approve_pull_request_reviews`), auto-merge enabled, squash-only, delete branch on
merge; after the merge, `agent review / verdict` joins the required status checks. The
`/code-review` of the PR itself caught ten issues, two of them fatal (a placeholder API key
in the job env would have out-ranked the subscription token; the PR's own `pnpm install`
ran in the job holding the secret) — fixed by making the reviewer read-only: it never runs
PR code.

### 2026-09-30 — public repo, CI green, Send to Kindle (issue #11)

Repo anonymised and squashed to one commit, then public; CI runs and passes; `main`
protected. Then the first feature through the `/feature` loop: **Send to Kindle** (DECISIONS
#150) - EPUB built by the app, mailed over SMTP, local mailbox as the provider in dev and
test. 5 unit, 6 int, 1 real e2e (an actual email with the attachment read back from the
mailbox), 1 mock e2e. **Gates:** lint ✅ · typecheck ✅ · unit+int 1024 ✅ · guardrails 29 ✅ ·
schema 6 ✅ · e2e mock 134 ✅ · e2e real 6 ✅.

