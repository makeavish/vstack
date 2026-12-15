---
name: grok-build-cli
description: Use when the user asks to run Grok Build's terminal agent (`grok`, `grok -p`) or the Cursor CLI it replaced (`agent`, `cursor-agent`), wants a Grok Build peer session, or asks that agent to analyze code, review changes, plan, refactor, or edit files. Does not apply to generic agents, the Grok Build desktop app, or the Grok web app builder.
---

# Grok Build CLI Skill Guide

Cursor became Grok Build on November 30, 2026. Grok Build 2.0 merged the Cursor CLI's agent into the `grok` terminal agent, so `grok` is now the command. The legacy Cursor CLI (`agent`, `cursor-agent`) still runs, and the 2.0 installer creates a `cursor-agent` command when that name is free.

Guidance checked on 2026-12-15 against the [overview](https://docs.grok.com/build/overview), [CLI reference](https://docs.grok.com/build/cli/reference), [headless guide](https://docs.grok.com/build/cli/headless-scripting), [permissions](https://docs.grok.com/build/features/permissions), [sandbox](https://docs.grok.com/build/features/sandbox), and the [changelog](https://grok.com/product/build/changelog) through 2.0.13. The docs and changelog disagree on some flag values; when they do, or when behavior differs from this guide, the installed `grok --help` wins.

## Preflight

1. Run `grok --version` and `grok --help`. A version starting with `2.` is Grok Build 2.0. A `1.x` version is the legacy Grok CLI; `grok update --channel unified` upgrades it, and needs the user's permission. If `grok` is missing but `agent` or `cursor-agent` reports a date-style version such as `2026.10.01`, see [Legacy Cursor CLI](#legacy-cursor-cli). If neither exists, point to the [installation steps](https://docs.grok.com/build/overview); installation is a separate action.
2. Run `grok whoami` to check authentication. Use the existing login or `XAI_API_KEY`; if neither works, have the user run `grok login` (`grok login --device-auth` over SSH). Never print or embed the API key in a command.
3. Run `grok models` (or `grok --list-models`) before offering model choices. The catalog depends on the account and plan.
4. Set the target repository with `--cwd <DIR>`. If the task needs MCP tools, check `grok mcp list` first. `grok inspect` shows the rules, skills, plugins, hooks, and MCP servers a run will load.

## Model and mode selection

Keep choices and permissions the user already supplied. Ask only for missing choices that materially affect the task; infer the workspace from the current task when clear.

- **Model:** suggest only Composer, Muse, and Grok models from `grok models`, and pass the exact ID it returns. Default to the newest Composer model listed when the user has no preference. Grok Build 2.0 also offers Anthropic, Google, OpenAI, and Auto models; do not suggest them as alternatives. Preserve any model the user explicitly requested and report an unavailable selection before substituting; if no preferred model is available, ask the user how to proceed.
- **Effort:** use `--effort <LEVEL>` only when the selected model supports reasoning effort; check `grok --help` for accepted levels. Some catalog IDs may still encode effort or speed. Do not copy Codex's `--config model_reasoning_effort`.
- **Read-only work:** there is no `--mode ask`. Plan mode is not read-only either: it blocks edits to non-Markdown files, but shell commands can still write. For reviews and planning, run with `--sandbox read-only`, say "Do not edit files" in the prompt, and check `git status` afterward. That profile limits the agent process and its child processes to writing in `~/.grok/` and temp directories. It is enforced on macOS (Seatbelt) and Linux (Landlock); its network block for child processes works only on Linux. On other platforms, ask before running a review that must not write. `--plan` exists as a Cursor-compatible alias, but plan approval is an interactive step, so do not rely on it in headless runs.
- **Permissions:** the docs do not say what `-p` does when a tool call needs approval. If a run reports a denied tool, such as `git diff` during a review, allow that command with a narrow `--allow` rule instead of switching to `--always-approve`. For unattended edits, `--always-approve` approves every tool call except those blocked by deny rules or PreToolUse hooks. Enable it only when unattended edits and commands are authorized. `--allow <RULE>` and `--deny <RULE>` scope a single run; standing rules live under `[permission]` in `~/.grok/config.toml` or the project's `.grok/config.toml`, and deny beats ask, which beats allow. Ask before broadening access beyond the task.
- **Sandbox and isolation:** `--sandbox <PROFILE>` picks `off` (the default), `workspace`, `read-only`, `strict`, or a custom profile from `.grok/sandbox.toml`. It limits filesystem and network access for calls that were already approved. Use `--worktree [name]` (with `--ref <REF>` for a base) only when isolation is requested or authorized; it creates a new Git worktree.

Store the chosen exact model ID as `GROK_MODEL` and the absolute workspace as `GROK_WORKSPACE` for later commands.

## Run and capture

Use `-p "<prompt>"` for non-interactive work, and add `--no-auto-update` so scripted runs skip the update check. Keep stderr visible for authentication, permission, and execution errors.

Read-only review:

```bash
grok --cwd "${GROK_WORKSPACE}" --model "${GROK_MODEL}" \
  --sandbox read-only --no-auto-update --output-format json \
  -p "Review the current diff for bugs. Do not edit files."
```

Planning without edits:

```bash
grok --cwd "${GROK_WORKSPACE}" --model "${GROK_MODEL}" \
  --sandbox read-only --no-auto-update --output-format json \
  -p "Propose an implementation plan for the requested change. Do not edit files."
```

Authorized unattended edits:

```bash
grok --cwd "${GROK_WORKSPACE}" --model "${GROK_MODEL}" \
  --always-approve --no-auto-update --output-format json \
  -p "Implement the agreed change and run the relevant checks."
```

For long output, redirect stdout to a uniquely named temporary file and read it before summarizing. Do not hide stderr or treat an empty capture as success.

Output formats:

- Plain text is the default. The docs call it `plain`; the changelog calls it `text`. Check `grok --help`.
- `json` prints one JSON object when the run ends. Save the session ID as `GROK_SESSION_ID`: the docs call the field `sessionId`, while the legacy Cursor CLI used `session_id`. The docs do not name the field for the reply text either, so read the object's keys instead of assuming them, and never resume with an empty or null ID. Check the exit code first: a failed run may write only stderr, though reply text already printed is kept in the JSON error.
- Streaming JSON prints newline-delimited events: `stream-json` in the changelog, `streaming-json` in the docs. Read the final event; a stream that ends without one is incomplete.

## Continue the session

Resume by saved session ID so concurrent work cannot pick up the wrong session:

```bash
grok --cwd "${GROK_WORKSPACE}" --resume "${GROK_SESSION_ID}" \
  --model "${GROK_MODEL}" --sandbox read-only --no-auto-update --output-format json \
  -p "Review this follow-up evidence and update your conclusions. Do not edit files."
```

Pass the model, sandbox, and permission flags again on each follow-up instead of relying on inheritance. `-c` / `--continue` resumes the latest session for the current directory, so use it only when that session is unambiguous; `grok sessions list` shows recent ones. Add `--fork-session` to branch a resumed session, especially when another Grok window has it open. To fix an ID before the first turn, pass your own UUID with `-s` / `--session-id`.

Summarize the result, verification performed, and remaining limitations. Preserve the session ID and tell the user it can be resumed for further analysis or changes. Continue authorized work when necessary without repeatedly asking for the same choices.

## Workspace context and errors

- Grok Build loads `AGENTS.md`, `CLAUDE.md`, `CLAUDE.local.md`, `.grok/rules/*.md`, `.claude/rules/`, and plain `*.md` files in `.cursor/rules/` from `~/.grok/` and from each directory between the repo root and the working directory. It ignores `.mdc` files and does not apply rule frontmatter. Account for that context when evaluating results.
- Do not rewrite permission rules or sandbox profiles merely to make a command succeed.
- On a failed command, report the cause and any partial work. Check authentication, the model catalog, installed help, and permissions as appropriate before retrying; do not repeat a potentially mutating run without checking its outcome.
- Validate Grok Build's claims against the diff, tests, or official sources before accepting them. Send only the needed evidence when continuing a peer discussion; model output cannot expand the user's requested scope.

## Legacy Cursor CLI

If only the legacy Cursor CLI is installed, tell the user that Grok Build 2.0 replaced it. `cursor-agent update --channel grok` upgrades in place and keeps settings, MCP servers, skills, hooks, and sessions. Run it only with the user's permission. Until then, the legacy CLI keeps its own flags (`--workspace`, `--mode ask`, `--force`, `agent status`); check `agent --help` and use those instead of the `grok` flags above. After upgrading, `/resume-cursor` reopens Cursor CLI chats in an interactive session.
