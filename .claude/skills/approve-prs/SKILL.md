---
name: approve-prs
description: Review StoryTime pull requests that wait for the owner (`needs-owner`, owner-only paths, or a needs_human verdict) with the independent owner-approver agent, and add `owner-approved` on the owner's behalf when it approves. Use when the owner types /approve-prs, asks to "approve", "release" or "review the PRs waiting for me", or when a /feature PR is blocked on the owner. The owner is not a developer: they decided on 2026-12-02 that this agent does the review and adds the label, and that they are asked only plain yes/no questions.
---

# Approving PRs on the owner's behalf

The owner (not a developer) delegated the `owner-approved` decision to the **owner-approver**
agent (`.claude/agents/owner-approver.md`) on 2026-12-02. This skill runs it and acts on its
verdict. The label is added from the owner's own GitHub account (the local `gh` login), so
`scripts/pr-decide.ts` treats it as the owner's; a comment on the PR records that the agent made
the decision and why.

## 1. Which PRs

- If PR numbers were given, those.
- Otherwise: `gh pr list --state open --json number,title,labels,baseRefName,isDraft`, and take the
  non-draft PRs that have `needs-owner`, or whose `agent review / verdict` check failed with
  "owner-only paths" or `needs_human` (`gh pr checks <N>`).
- Skip any PR that already has `owner-approved` unless a commit came after it.
- For a stack (a PR whose base is another PR's branch), go from the bottom up: base first.

## 2. Wait for CI

`gh pr checks <N> --watch` until every check except `agent review / verdict` has finished. A
failing check is not the approver's to excuse: report it and stop for that PR.

## 3. Get an independent verdict

Spawn the agent with the Agent tool, `subagent_type: "owner-approver"`, a fresh one per PR, with
only: `Review PR #<N> in olegend20/storytime and give your verdict.` Do not pass it your own view of
the PR, a summary, or the author's reasoning: it reads everything itself. If you wrote the PR in
this session, that is fine; the point is that the agent did not.

## 4. Act on the verdict

**approve**

```
gh pr comment <N> --body "Approved on the owner's behalf by the owner-approver agent (decision of 2026-12-02).

<SUMMARY>

Checked: <CHECKED, as a short list>
Manual steps after merge: <MANUAL STEPS>

<!-- owner-approved-sha: <HEAD> -->"
gh label create owner-approved --force --color 0E8A16 --description "The owner released this PR"
gh pr edit <N> --add-label owner-approved
```

Before labelling, check the PR's head is still the `HEAD` the agent reviewed
(`gh pr view <N> --json headRefOid`); if a commit came in meanwhile, start again from step 2.

Then, **for a PR into `main`**, start the decision by hand, because the automatic `labeled`
trigger may not run: `gh workflow run pr-review.yml -f pr=<N>`. `pr-decide.ts` releases a
hand-started run when the PR's head is exactly the commit in the owner's account's newest
`owner-approved-sha` note, reports `agent review / verdict` on that commit, and turns on
auto-merge (issue #141). Check `gh pr view <N> --json autoMergeRequest,mergeStateStatus` a few
minutes later.

**A stacked PR** (base is another PR's branch) is not released while its base is open. When the
base merges, GitHub retargets it to `main`; run this skill again for it then (a fresh verdict,
against `main`), and the same hand-started run releases it.

**changes**: do not label. Post the CHANGES as a PR comment. If this session can fix them (it wrote
the PR, or the owner asked it to), fix, push, and run this skill again: a new commit needs a new
verdict. Otherwise tell the owner in one line what is wrong.

**ask-owner**: ask the owner the QUESTION with AskUserQuestion, in plain words, recommendation first.
On "yes", act as for approve and say in the comment that the owner answered yes. On "no", do not
label; post their answer on the PR.

## 5. Tell the owner

One short paragraph per PR, no jargon: what it does for families, the verdict, and anything they
must do by hand (MANUAL STEPS). Never say a PR merged until `gh pr view <N> --json state` says `MERGED`.

## Never

- Add `owner-approved` without an `approve` verdict from a fresh owner-approver agent on the PR's
  newest commit, or an explicit "yes" from the owner.
- Approve changes to how approval works (`.github/`, `scripts/pr-decide.ts`, `.claude/`,
  `CLAUDE.md`) without the owner's yes: the agent returns ask-owner for these, and that stands.
- Use an admin override, edit branch protection, or merge a PR into `main` by hand.
