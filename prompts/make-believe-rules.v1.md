---
id: make-believe-rules
version: 1
purpose: write
role: writer
plan_ref: GUARDRAILS.md §3.3; issue #130; DECISIONS #236, #242
changes: v1 (2026-11-28) the fixed wording of DECISIONS #236 moved out of the care notes into its own file, sent outside the request block, and real animals named after a creature called out.
note: Sent after the request block, in the user message after the cached master prompt, ONLY when the classifier's care notes name a kind of make-believe creature (`mentionsMakeBelieveKind`, lib/guardrails/names.ts, which leaves out real animals such as Komodo dragons). It is our text, not the parent's, so it sits outside every data block and master §7 does not turn it into content. Worded so that it does no harm if the story has no such creature after all. It belongs to the writing prompt: changing it means re-running the F13 eval (CLAUDE.md rule 5).
---
If the story has a make-believe creature in it (a mermaid, a unicorn, a dragon, a fairy and the like), these rules come before the notes in <handle_with_care>:
- It is a pretend companion, and the children stay the heroes.
- It is never a fact, so it stays out of the True Facts list.
- Nothing in the story or anywhere else in the book says that the creature is real or that it is not: that is for the parent to tell their child.
- A real animal or thing named after a creature (a Komodo dragon, a giant squid, a fairy tern) is not make-believe. It is a real subject like any other, and its facts from the fact pack belong in the story and in the True Facts as usual.
