---
name: file-pr
description: File a concise pull request with supporting evidence. Use when the user asks to file, open, or create a PR, or to publish or update a GitHub PR artifact.
---

# File PR

For an artifact-only request, go straight to "PR artifacts" on the specified
PR. Leave its title, description, and comments alone.

Before filing, check whether a PR for this branch already exists. Review the
diff locally against the base branch (usually `origin/main`) to make sure its
contents match the goal.

PR titles usually become commit messages, so follow the repository's title
conventions. Look at recently merged PRs and Git history for examples. Prefer a
concise, human-readable title that explains why the change matters:

BAD

> ❌ perf(server): negotiate permessage-deflate on the websocket

GOOD

> ✅ perf(server): cut websocket frame size by 70%+ with gzipping

Open the description with a simple explanation of the problem based on the
user's original prompt, then briefly explain the solution. Do not lead with an
implementation inventory:

BAD

> ❌ Removed implicit workspace carry-over from every "new thread" entry point (cmd+n / cmd+shift+o, sidebar v1/v2 buttons, command palette). New threads inherit only the project from context; branch, worktree, and env mode always come from the configured defaults. Deleted buildContextualThreadOptions, startNewThreadInProjectFromContext, and the v1 sidebar's seed-context machinery.

GOOD

> ✅ My "new worktree" default was ignored when starting new threads on existing worktrees. Super unintuitive. Now your preferences always apply.

Include a brief Verification section stating how you proved the change (repro
command output, temporary test run before cleanup, scenario run, or
before/after captures). When no permanent test cleared the repo's bar, write
`Tests kept: none` and show the proof instead.

End the description with the model name and harness that made the changes, for
example `Created with <model> in <harness>.` Include subagent models that wrote
part of the change. Use the human-readable model name reported by the harness,
runtime info, or model catalog rather than a raw slug. Treat models reported by
the harness as public by default; do not omit or replace a known model name
because it is newer than your training cutoff or unfamiliar. Use the harness
name alone only when the harness does not expose a model identity, and never
substitute another model's name.

Before submission, check the title, description, quotes, and attachments for
secrets and private details.

Open a real PR rather than a draft so review bots run. If `gh pr create` fails
because the GraphQL rate limit is used up, open it through REST with
`gh api repos/<owner>/<repo>/pulls -f title=... -f head=... -f base=... -F body=@<file>`.

Do not post a follow-up PR comment unless it serves the user's request. When a
comment is needed, use the `leaving-pr-comments` skill.

## PR artifacts

If the PR changes **5 or more files** or **200 or more lines** (additions +
deletions), publish at least one report in its **Artifacts** tab, even if
one command proves the change. Count the full PR diff against the freshly
fetched base (e.g. `git diff --numstat origin/main...HEAD`). Exclude
test files, generated files, vendored code, lockfiles, pure renames, and
formatting-only changes from both counts.

Requested artifacts are required at any size. For other small PRs, keep
simple results in Verification and publish only evidence worth inspecting
separately.

Write every artifact for someone who hasn't read the PR or the original
request. Start by explaining the problem, what the PR changes, and why it
matters. Link to the key changes and show what you checked and observed.

For a new report, prefer self-contained HTML (`embedded_html`) when a visual
makes the change easier to understand. For example, diagram a request path
or chart measured timings. Otherwise, use Markdown (`generic`), such as a
short code tour or test summary. Attach screenshots and videos to Markdown
reports.

Keep HTML styles, data, and assets inline. Add interaction only when it
helps reviewers explore the evidence. Before publishing, render the report
and check that labels are legible, the visual matches the evidence, and
any controls work.

Check the report source and attachments for secrets and private details.
Publish only material intended for the PR's audience. Pin each version to the
full SHA you actually checked. Reuse the same name and type to update your
report in place. Rerun the check before associating it with a newer commit.

Use GitHub MCP's `pull_request_artifact_write` with `method=publish`, `name`,
`body`, `commit_oid`, and `type`. If the tool is missing, use the
[REST API](https://docs.github.com/en/rest/pulls/artifacts) with the PR's
base repository (`owner/repo`) and number.

```sh
gh api --method PUT "repos/$repo/pulls/$pr/artifacts/render-time" \
  -f type=embedded_html -f commit_oid="$sha" -F body=@report.html
```

For screenshots or video, publish with the
[gh-pr-artifact extension](https://github.com/github/gh-pr-artifact).
Reference each file in Markdown (e.g. `![Before](before.png)`) and pass
`--attach` for each one.

```sh
gh pr-artifact publish "$pr_url" --name ui-diff --commit "$sha" \
  --body-file report.md --attach before.png --attach after.png
```

Read back the artifact by its PR-scoped `number` with
`pull_request_artifact_read` (`method=get`) or REST. Verify the commit,
content, and attachments. For an artifact-only request, return the link
directly. Otherwise edit the latest PR description to add
`<pr-url>/artifacts/<number>` beside the result in Verification. If GraphQL
is rate-limited, send the full updated description with
`gh api --method PATCH "repos/$repo/pulls/$pr" -F body=@description.md`.

If publishing or verification fails, tell the user why and keep the proof
inline when filing. For a required artifact, provide the local report and
flag the unmet requirement.
