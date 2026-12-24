---
name: merge-ready
description: Use when the user says "merge-ready" as an instruction, asks to get or take a change or PR to merge-ready. Do not use for questions about whether something is ready to merge, or when the user asks you to merge.
---

# Merge Ready

The user is not watching this thread. They read your updates and your final
message long after you stop. Own the work from its current state to an open
pull request that they can merge without checking anything again. Never merge
it.

Apply this skill only when the user clearly asked for it. Otherwise do not
assume this autonomy.

## What the request grants

- Commit, push, rebase, resolve conflicts, and use `--force-with-lease` on
  this task's branch.
- Use the test methods that proof needs without asking first. This replaces
  ask-first or leave-it-to-the-user rules in project files for this task,
  including rules for browser automation, computer use, simulators, running
  the app or a dev server, and screenshots. Rules that name the correct
  command, fixture, or check still apply, and so does the repo's bar for
  which tests to keep in CI. A harness or system approval prompt still
  applies.

It does not grant:

- Merging, enabling auto-merge, entering a merge queue, pushing to the default
  branch, bypassing branch protection, or delegating any of these.
- Deleting data, touching production, changing things outside the repo,
  closing a PR, or force-pushing any other branch.

## Steps

1. **Block automatic merging.** If a PR already exists, disable auto-merge
   (`gh pr merge <pr> --disable-auto`) and remove it from any merge queue.
   Check again before each push. If you cannot prevent an automatic merge,
   ask before you continue.
2. **Finish the change.** Reach the user's goal with the smallest change that
   works. Fix the case that happened, not every case that could. If you are
   on the default branch, create a branch first.
3. **Prove it.** See "Proof".
4. **Review it.** See "Review".
5. **File the PR.** See "Filing the PR".
6. **Babysit the PR.** See "Babysitting".
7. **Hand off** after checking the "Readiness gate". Follow "Handoff" for
   every outcome, even if approval is pending, you are blocked, or someone
   else merged the PR.

Stay active from step 1 to step 7. If you end your turn while checks or bots
are pending and nothing is set to wake you, the work stops, because nobody
will prompt you again.

## Proof

Proof is evidence you observed yourself in this session: command output, a
reproduction, a screenshot. Use the most direct proof the change allows:

- Reproduce the original failure, apply the fix, then watch the same
  reproduction pass.
- Run the checks that the repo's CI runs (typecheck, lint, tests).
- Proof is not automatically a permanent CI test. A temporary test that fails
  before the fix and passes after is valid proof; delete it before committing
  unless it clears the repo's testing bar (or, if the repo has none, guards a
  realistic user-facing regression that types, lint, and existing tests miss).
  Record ephemeral proof in the PR's Verification note (`Tests kept: none` is
  fine).
- For UI and runtime behavior, run the app and look at the change. Green
  mocked tests do not prove that the user experience works.

Get proof again for each later fix before you push it, and after behavior
changes or meaningful conflict fixes. If you cannot find a way to prove a
change, ask the user.

## Review

Use the `review-loop` skill to review the change before you file the PR. This
request counts as asking to ship, so push once the loop agrees, and add its
`Reviewed with review-loop` line to the PR description.

Run the loop again when behavior code changes after it agrees, for example
after a fix during babysitting. A timeout, an error, or no reply is not
agreement. If the loop ends stuck, the review did not agree.
Report both sides in the handoff. If the loop cannot reach a reviewer from
another lab, ask the user.

## Filing the PR

- Check whether a PR for this branch already exists.
- Rebase onto the latest default branch, then review the diff against it.
- Follow the repo's title conventions; look at recently merged PRs. Say why
  the change matters, not which mechanism changed.
- Open the description with the problem in plain words, then the solution.
  Do not lead with an inventory of changes. Include a brief Verification note
  showing how you proved the change (`Tests kept: none` is fine when no
  permanent test cleared the bar).
- Check the title, description, and attachments for secrets and private
  details.
- Open a real PR, not a draft, so review bots run.
- For new and existing PRs, follow "PR artifacts" in the `file-pr` skill to
  decide when to publish, choose visual HTML or Markdown, and verify the report.

## Babysitting

Use one watcher per PR. Never write your own polling or `sleep` loop.

- **In T3 Code:** handle the existing checks and comments. Summarize any
  new decisions in a progress update before calling `watch_pull_request`
  and ending your turn. On each wake, reread "Readiness gate" and "Handoff"
  and check the live PR yourself. If checks or bots are still pending, keep
  the watcher active. When handing back, call `unwatch_pull_request` first,
  then send the full handoff with all three decision groups in your final
  message. Unwatch before asking the user a question, too.
- **Elsewhere:** run `gh pr checks <pr> --watch` as one blocking command. Add
  `--required` when the repo marks required checks. Start it again after
  each push.

Act only on checks and comments newer than the latest push. Verify every bot
finding against the source before you change code. Fix real findings and CI
failures. Tell repository failures apart from infrastructure flakes. When you
dismiss a finding, reply with a written reason, then resolve the thread after
the reply is posted.

Keep the PR at the size the goal needs. Prove each fix before you push it,
and commit a new test only if it clears the repo's testing bar; do not add a
test by default for every review-round fix. Decline unneeded tests, guards
for edge cases that do not matter, and small performance costs, citing the
repo's testing bar when you decline a test ask, and list them as follow-ups.
If another PR makes this one obsolete, stop and ask the user.

After each push, reapply the `file-pr` artifact rule to the full PR diff.
Publish missing required reports and refresh existing required reports
in place with proof from the new head. Update optional reports when you
have fresh evidence.

Use the `leaving-pr-comments` skill for every comment you post on the user's
behalf.

## Readiness gate

Fetch the target branch and check the live PR: head, base, checks, reviews,
and mergeability. All of these must be true on the latest commit:

- Your proof covers every change in the final diff.
- Every required artifact has been read back, explains the PR on its own,
  matches the latest head SHA, and is linked in Verification. Inline proof
  alone cannot satisfy this requirement.
- Required checks are green.
- Review bots have finished, and each finding is fixed or dismissed with a
  written reason.
- The `review-loop` review agreed on the current behavior diff.
- All required human approvals are in and no human review still requests
  changes.
- The branch is up to date with the default branch, and GitHub reports it as
  mergeable.
- The PR is open, not a draft, and not set to merge without the user.

You can ignore an automated review that only asks for human review when you
have high confidence in the change.

## Handoff

Give one verdict:

- **Ready to merge:** the gate passes. Leave the PR open and unmerged.
- **Waiting for required approval:** only human approval remains. Confirm
  that this is the actual blocker.
- **Blocked:** say what prevents readiness, what you tried, and what is
  needed.

If someone else merged the PR, report that instead.

Report the PR link, final head SHA, verdict, whether the PR is still open
and unmerged, review outcome (model, rounds, declined findings), proof and
remaining risks. Say what ran locally and in CI. For a reproduction, say
which parts used real dependencies, which used fixtures and what went
untested.

Include **Decisions** in every final handoff, even if progress updates
already covered the choices. Before sending, check that all three labels
below appear in order. Write "None" for an empty group. Compare the draft
with the original request, final diff and actions taken outside the PR.
Add any missing choices, especially changes beyond the original request and
anything posted as the user.

- **Hard to undo once merged:** a choice that is costly to change after it
  ships, because people, other systems, or stored data start to depend on
  it. Examples: a public name or default, the shape of stored data, data
  sent to a third party, a change not marked as breaking. For each, say what
  you chose, what locks it (the merge, the next release, the first deploy),
  and what to change before then to choose differently.
- **Already done outside the PR:** an action that stays done if the PR never
  merges, such as an issue you edited, a comment you posted, a setting you
  changed, or money you spent. Say whether the user asked for it, and how to
  undo it or that it cannot be undone.
- **Easy to change later:** everything else, one line each.

If the user's instructions list what they treat as hard to undo, apply that
list: a choice on it goes in the first group, and an action already taken
stays in the second. If you cannot tell which group fits, use the first and
say why.

## Asking the user

A question in a normal message goes unseen, and the thread looks done. Use
the harness's question tool so the thread shows that it is waiting:
`AskUserQuestion` in Claude Code, `request_user_input` in Codex. Put all the
context in the question: the PR link, what blocks you, and the options with
your recommendation first.

Ask only when you cannot continue alone:

- You cannot prove the change.
- The readiness gate cannot pass and you cannot fix it yourself. If only
  human approval is missing, give the full "Waiting for required approval"
  handoff instead of asking a question.
- The next step is outside the grant above.
- The goal is ambiguous in a way that changes the result.
- Another PR makes this one obsolete.
- You cannot prevent an automatic merge.

Decide everything else yourself with sensible defaults, and list those
decisions in the handoff. If no question tool is available, or it returns no
answer, leave the PR open and unmerged, and start your final message with the
question.
