---
name: review-loop
description: Review a change in a loop with a model from a different AI lab, defaulting to the latest Claude Opus. Use when the user says "review loop" or "codex loop".
---

# review-loop

This is a workflow for making your code changes more correct before (or
sometimes after) filing a pull request. tl;dr - have a model from another AI
lab review your code in a loop.

The reviewer hunts; you judge. It's a miner that can't tell a rock from a
diamond: good at digging up candidate problems, bad at knowing which ones
matter. Treat each finding as a lead to verify. Give its severity labels,
verdict, and sense of priority no weight. Decide what's real and what matters
yourself, then make the smallest change that fixes what matters. Watch for
scope creep.

## Reviewer

The reviewer comes from a different lab than the model doing the work, so the
two do not share blind spots. A lab is the company that trained a model:
OpenAI for GPT, Anthropic for Claude, Google for Gemini, xAI for Grok. It is
not the harness, CLI, or provider that serves the model. One provider can
serve models from several labs, so go by the model.

Take your own model and its lab from what the harness reports. Do not guess.
Then pick the reviewer in this order:

1. A model the user names as the reviewer. Use it even if it is from your
   own lab, and say so in the report. Naming the model that does the work
   does not name a reviewer, and neither does "codex loop", this skill's old
   name.
2. The order of labs or models in the user's instruction files, skipping your
   own lab.
3. Try Anthropic first, then OpenAI, Google, and xAI. Skip your own lab
   and any lab whose reviewer is unavailable.

If the user hasn't named a reviewer model, use the latest available Claude
Opus for Anthropic and the flagship model for other labs. Resolve the model
from the harness or CLI at the start of the loop. Do not hardcode a model ID.
Use `xhigh` reasoning effort or the nearest supported level unless the user
specifies an effort. Record provider, model, and effort only if exposed.

The reviewer's lab, and the provider that serves it, receive the diff and
the code it reads. If the user's instructions limit which vendors may see
the repo, pick only a model and route within that limit.

If you cannot reach a reviewer from another lab, report the blocker. Do not
fall back to a model from your own lab.

## Budget

- Default: 3 rounds total. Round 1 is full. Later rounds check only
  changed code and open findings.
- Extend to 5 only for security, permissions, auth, data loss, or
  state/concurrency, while a finding you rate blocker or should stays open.
  Or when the user asks.
- Stop early if a round turns up nothing you rate above nit. Declined nits,
  comment/doc/format-only fixes, and deleting or trimming low-value tests
  need no new round.
- One reviewer only, the same one every round. It must not start subagents
  or reviewers.
- Keep a ledger: id, your severity (not the reviewer's), outcome, usage if
  returned. Never guess it.

## 1. Scope

Run `git status --short`. Do not stash, discard, or include unrelated
changes. Limit review to the change paths if they separate cleanly.
Otherwise stop and ask.

Find the base after `git fetch origin`:

- PR: `gh pr view <n> --json baseRefName,headRefOid`. Check out the branch
  only if clean. Confirm `HEAD` is the PR head, or ahead only by this
  change. Base: `git merge-base HEAD origin/<baseRefName>`.
- Local: `git merge-base HEAD origin/<default-branch>`. No remote: a base
  the user names, or `HEAD` for uncommitted changes only.

The change is base to working tree in those paths, with untracked files.
Use one diff command all rounds. State intent and out-of-scope in 1-2
sentences. Run covering checks. Do not send code this change breaks. Note
missing or pre-failing checks in the brief.

## 2. Start the reviewer

In T3 Code, call `orchestrator_capabilities` to find the reviewer's model and
how to set effort. For the default Opus reviewer, use `search: "opus"` and
pass the newest available Opus ID in `target.model`. When more than one
provider lists the model, prefer the one run by the model's own lab.
Use `delegate_task` every round
(`role: "review"`, `mode: "async"`). Save `taskId`. New `clientRequestId` per
round. `childThreadId` is storage, not the next target. Do not use
`t3_thread_send`, `create_threads`, or `t3_thread_launch` for review. If T3
tools are not listed, try one direct capability call.

Outside T3 Code, run the reviewer's CLI with the read-only review command
from the matching skill:

- OpenAI: `codex` (`codex exec --sandbox read-only`)
- Anthropic: `claude-cli` (`claude -p --permission-mode manual --model opus`
  by default). Replace `opus` with the requested model or, if the alias lags,
  the latest available Opus ID.
- Google: `antigravity-cli` (`agy --model "${AGY_MODEL}" --sandbox -p`).
  In each shell call, set `AGY_MODEL` in a separate statement before running
  `agy`. Use the exact slug from `agy models` for the selected reviewer and effort.
- xAI: `grok-build-cli` (`grok --sandbox read-only -p`)

Skip that skill's setup and follow-up questions; the choices above and this
loop answer them. Save the session ID and resume that session for later
rounds.

A lab is reachable when one of these routes can run its model now. A missing
CLI, a disabled provider, or a failed sign-in means it is not: move to the
next lab.

Do not edit scoped files while review runs. Wait for the reply or notice. Do
not poll or start a second reviewer. Timeout, error, or no reply is not
approval. On failure, cancel, verify stop, restart with the ledger.

Round 1 brief (the reviewer gets no history):

```
Review only. Do not edit, commit, push, comment on PRs, or start subagents.
Repo: <abs path> Base: <sha> Intent: <intent> Out of scope: <scope> Checks: <results>
See: git diff <base> [-- <paths>]; git status --short (read untracked).
Read surrounding code. Find bugs, broken callers, mismatch with intent.
Skip style unless it hides a bug. Hold to the smallest change. Flag code,
guards, or low-value/redundant tests the intent does not need (name the fix:
delete, trim, or fold). Do not ask for permanent tests on rare cases, UI
polish, or nits; ask for a test only when you name the realistic future
regression and why existing checks miss it. Other paths, rare cases, small
perf, extra compat: nits.
blocker = intended case wrong. should = real bug callers will hit, in intent. nit = rest.
Reply:
VERDICT: APPROVE or CHANGES
R1 [blocker|should|nit] <file>:<line> <claim>. Fix: <suggestion> (stable ids)
```

## 3. Answer findings

Verify each finding yourself: read the code, and reproduce it when you can.
Then rate it with the definitions in the brief. The reviewer's label,
confidence, and reasoning about impact count for nothing. Another path, rare
case, small cost, or a bare "add a test" ask that does not clear the repo's
testing bar is a nit.

- Agree: smallest fix. Prefer delete or narrow over new lock, cache,
  helper, or option. Fix the case that happened and prove the fix (repro,
  throwaway test, or runtime check). Commit a permanent test only if it
  clears the repo's testing bar; delete throwaway repro tests after
  verifying. Never add tests to satisfy a nit or optional suggestion.
- Disagree: say why, with evidence (file:line, test, output).
- Out of scope or nit: decline in one line. List as follow-up.

Update the ledger. Re-run checks and `git diff --shortstat <base>`. If
review grew the diff, cut first. Do not agree just to end the loop, and do
not fix something because the reviewer repeats it.

## 4. Next round

Start one only if budget remains and a finding you rate blocker or should is
open, behavior code changed, or the last round did not cover the current
behavior diff. Use a fresh `delegate_task` in T3 Code, or resume the saved
CLI session. Send the round 1 brief, the ledger (`fixed:` / `disagree:` /
`declined:` + evidence), the same base diff, and the change since last round.
Tell the reviewer: open ids and changed code only. Mark each old id
`resolved` or `still open: <reason>`.

## 5. Stop and ship

Agreed: the last round covered the current behavior diff, every finding you
rate blocker or should is fixed, and you have no concern of your own. The
reviewer's verdict does not decide this. APPROVE means only that the hunt
came up empty; CHANGES that rests on findings you declined does not block. A
timeout, error, or no reply is not a round.

Stuck: after two replies the reviewer still disputes whether a bug is real
and no test or code reading settles it, or budget ends with a blocker or
should open. Show both sides in 2-3 lines each. The user decides. How much a
finding matters is your call, not a dispute for the user.

Do not push during the loop. Push after agreement only if the user asked
to push, ship, or update the PR. If you push to a PR, add this line to the
PR description, before any attribution lines:

`Reviewed with review-loop: <N> rounds with <model>. Reviewer verdict: <verdict>`,

where `<verdict>` is `approved`, or `changes requested; remaining findings
declined` if the reviewer's last round asked for changes.

Add `on <effort>` only if verified.

Report: rounds, the reviewer's model and lab, its last verdict, what the
review changed, diff size before/after, fixed and declined findings with
reasons, usage if exposed (else say not), pushed or not.
