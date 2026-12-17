---
name: council
description: Get independent feedback on code, designs, documents, or ideas from three AI labs. Use only when the user asks for "council".
---

# Council

Run only on request. Infer what to review from context, whether a proposal,
a debugging hypothesis, or a diff. If unclear, ask before sharing anything.
Each round pays for three flagship models and sends the work to three vendors.

The delegates hunt; you judge, as in the `review-loop` skill. Treat each
finding as a lead to verify. Give their severity labels, verdicts, scores,
and sense of priority no weight, and do not count agreement between
delegates as evidence. Decide what's real and what matters yourself.

## Before a code audit

Address outstanding PR comments, fix known issues, and run relevant checks.
Give council the updated implementation; do not defer known fixes until
reviews return. If the user wants to discard the implementation and explore
new ideas, skip fixes to code being replaced.

## Members

Seat one model from each of three different labs, none of them your own,
unless the user's request names the members. A lab is the company that
trained a model: OpenAI for GPT, Anthropic for Claude, Google for Gemini,
xAI for Grok. It is not the harness, CLI, or provider that serves the model.
One provider can serve models from several labs, so go by the model. Take
your own model and its lab from what the harness reports. Do not guess.

Members the user names in the request sit first, even one from your own
lab; say so in the report. Naming the model that does the work does not name
a member. Members named in the user's instruction files sit next, skipping
any from your own lab. Fill each seat still open with the flagship model of
a lab that is not yours and not already seated, at high reasoning effort.
Examples when this was written: GPT Astra, Claude Opus, Gemini Neon, Grok.
Names change and each route lists its own models, so resolve them from the
harness or CLI list. Do not hardcode a model ID.

Each member's lab, and the provider that serves it, receive the work it
reviews. If the user's instructions limit which vendors may see the work,
pick only models and routes within that limit.

In T3 Code, use `orchestrator_capabilities` to resolve the models, then
`delegate_task` to start one delegate per model in parallel. When more than
one provider lists a model, prefer the one run by the model's own lab.
Elsewhere, use the harness's subagent tools, or this plugin's CLI skills
with their read-only review commands: `codex` for OpenAI, `claude-cli` for
Anthropic, `antigravity-cli` for Google, `grok-build-cli` for xAI. Skip
those skills' setup and follow-up questions; the choices above answer them.

If you cannot seat three this way, or a named member is unavailable, report
it and ask how to proceed instead of substituting. Never fill an open seat
from your own lab or with a second model from a lab already seated.

## Rounds

Give each delegate the request, constraints, and relevant context for an
independent, read-only review. No edits, commits, pushes, PR comments, or
subagents. Include this prompt.

> Does this solve the right problem and meet the requirements? Which
> assumptions might fail? What's missing or risky, including security and
> privacy? Would a simpler approach or doing nothing work better? Cite evidence.

For code reviews, also send the `review-loop` brief and request a score out
of 10. With verification proof, delegates should not deduct points for missing
permanent tests on narrow fixes, UI polish, or exotic edges. Ask them to
flag low-value or redundant new tests in the diff.

Verify each finding as it arrives. Check version-sensitive claims against
official docs or the changelog for the version in use. In the same round,
challenge disputed facts with evidence and ask the delegate to defend or
revise the claim.

Do not edit files while a blocking delegate reviews the same checkout.
If the user marks a delegate as non-blocking, do not wait for it. Treat a
late result as feedback and omit its score. A timeout, an error, or no
reply is not a review.

Count each full review pass as one round. A fresh review after fixes starts
a new round with the same members. Use the budget from `review-loop`: 3
rounds, or 5 for security, permissions, auth, data loss, or
state/concurrency while a finding you rate blocker or should stays open, or
when the user asks.

Rate findings yourself as in `review-loop`. Preserve the user's requirements.
Make the smallest in-scope fix for each blocker or should and decline the
rest in one line each. Keep one ledger, prefix ids with the delegate's name,
and merge duplicates.

After each round, briefly tell the user what you changed or declined,
why, and what's open. If another round runs, send reviewers that summary
and the updated work. Reopen settled findings only with new evidence.

## When to stop

Stop when the last round covered the current work (the behavior diff for
code), every blocker or should is fixed, and you have no concern of your own.
The delegates' verdicts and scores do not decide this. A score is an
opinion: report it, never chase it. Never add tests or extract helpers
solely to satisfy optional nits or to raise a score.

If evidence cannot settle a factual dispute after two replies, or the
budget ends with a blocker or should open, show both sides in 2-3 lines
each. The user decides. How much a finding matters is your call.

Do not let repeated reviews result in scope creep. It is your job to fight
to keep scope limited.

Do not push during a council. Push afterward only if the user asked to push,
ship, or update the PR.

## Report

Summarize the useful findings, the disagreements, what you fixed and what
you declined with reasons, and recommended next steps.

For code reviews only, include the score table. If the reviewed changes
are on the PR head, put it at the end of the PR description before attribution.

```markdown
## Council review

Rounds: 2

| Delegate | Round 1 | Round 2 |
| --- | --- | --- |
| GPT Astra | 7/10 | 9/10 |
| Gemini Neon | 8/10 | 10/10 |
| Grok | 7/10 | 9/10 |
```

If a delegate gives no score, write `no score`. Do not invent one.
If the PR is open, edit the description. Do not post a comment for this.
If there is no PR, or it does not have the reviewed changes, put the same
results in the final reply only.
