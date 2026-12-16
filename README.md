# vstack

Personal Codex and Claude Code agent skills for writing, plan review, cross-lab review loops and three-lab council reviews, filing concise pull requests, unattended merge-ready pull requests, pull request upkeep, and working with Claude Code CLI, OpenAI Codex CLI, Google Antigravity CLI, and Grok Build CLI (formerly Cursor CLI).

## Available Skills

| Skill | Description |
|-------|-------------|
| [antigravity-cli](plugins/personal/skills/antigravity-cli/SKILL.md) | General-purpose Antigravity CLI runner (`agy`, Google's successor to Gemini CLI) — code analysis, refactoring, and automated editing with model/autonomy/sandbox selection. Recommends Gemini 3.8 Flash when available, validates exact model slugs with `agy models`, and supports JSON output on current builds. |
| [claude-cli](plugins/personal/skills/claude-cli/SKILL.md) | General-purpose Claude Code CLI runner (`claude`, `claude -p`) — code analysis, refactoring, reviews, automated editing, background agents, and structured output. Covers Fable 5.1, Opus 5.5, Sonnet 5.5, and Haiku 4.5, with provider-specific alias guidance. Defaults to Opus; multiple Fable instances require explicit cost confirmation. |
| [codex](plugins/personal/skills/codex/SKILL.md) | Runs Codex CLI for code analysis, refactoring, and editing. Defaults to GPT-6.3 Astra (`gpt-6.3-astra`). You can choose another model, sandbox mode, reasoning effort, and fast mode. |
| [codex-plan-review](plugins/personal/skills/codex-plan-review/SKILL.md) | Claude sends the current plan to Codex, revises it based on feedback, and resubmits it until Codex approves or reaches 5 rounds. Defaults to GPT-6.3 Astra unless you specify another model. |
| [council](plugins/personal/skills/council/SKILL.md) | Gets review or feedback from three models at once, one from each of three AI labs other than the one doing the work. The delegates hunt and the agent judges, as in `review-loop`, with the same round budget. Each delegate scores a code review out of 10; scores go into a table in the PR description and are never chased. Opt-in only: every round pays for three flagship models and sends the work to three vendors. |
| [file-pr](plugins/personal/skills/file-pr/SKILL.md) | Files a short pull request that leads with the problem, not an inventory of changes: a title that says why the change matters, a Verification section, and a closing line that names the model and harness. Falls back to the REST API when GitHub's GraphQL rate limit is used up. |
| [grok-build-cli](plugins/personal/skills/grok-build-cli/SKILL.md) | General-purpose Grok Build CLI runner (`grok`, `grok -p`; formerly Cursor CLI) — code analysis, reviews, planning, refactoring, and automated editing with account-specific model discovery, read-only sandboxing, permissions, structured output, and session resume. Suggests Composer, Muse, and Grok models; defaults to Composer. Covers upgrading from the legacy Cursor CLI. |
| [leaving-pr-comments](plugins/personal/skills/leaving-pr-comments/SKILL.md) | Formats comments that an agent posts on GitHub on your behalf: an attribution callout, then a direct reply that leads with the conclusion. |
| [merge-ready](plugins/personal/skills/merge-ready/SKILL.md) | Takes a change to a pull request with nobody watching: proves it, reviews it with `review-loop`, files the PR, and babysits CI and review bots. Proof does not have to become a permanent test: a throwaway test is deleted unless it clears the repo's testing bar. Stops when the PR is ready for you to merge and never merges it. The handoff sorts the decisions it made for you by how hard they are to undo. |
| [modernize](plugins/personal/skills/modernize/SKILL.md) | Brings an old PR up to date and decides whether it should still exist: recommends modernize, rework, or close, then rebases and pushes only when the PR still belongs. |
| [review-loop](plugins/personal/skills/review-loop/SKILL.md) | Reviews a change in a loop with a model from a different AI lab than the one doing the work, so the two do not share blind spots: a Claude agent is reviewed by GPT, a GPT agent by Claude, then Gemini or Grok if the first choice is unreachable. The reviewer hunts for problems, the agent judges which are real and which matter, up to 3 rounds by default, a findings ledger, and the smallest fix for each real finding. Proves each fix without adding a test just to satisfy the reviewer. Runs through T3 Code delegation or the reviewer's CLI. Formerly `codex-loop`; still triggers on "codex loop". |
| [writing](plugins/personal/skills/writing/SKILL.md) | Draft, rewrite, critique, or unblock human-facing prose while preserving facts, voice, and genre-specific intent. Includes a pass for headings, lists, titles, and other short items that readers scan as a set, and sentence tests for buried actions, stacked nouns, and empty sentences. |

## Installation

Plugin version **1.18.0**.

### skills.sh

Install all skills:

```sh
npx skills add makeavish/vstack
```

Install individual skills:

```sh
npx skills add makeavish/vstack --skill antigravity-cli
npx skills add makeavish/vstack --skill claude-cli
npx skills add makeavish/vstack --skill codex
npx skills add makeavish/vstack --skill codex-plan-review
npx skills add makeavish/vstack --skill council
npx skills add makeavish/vstack --skill file-pr
npx skills add makeavish/vstack --skill grok-build-cli
npx skills add makeavish/vstack --skill leaving-pr-comments
npx skills add makeavish/vstack --skill merge-ready
npx skills add makeavish/vstack --skill modernize
npx skills add makeavish/vstack --skill review-loop
npx skills add makeavish/vstack --skill writing
```

Some skills call others. When installing individually, install the ones they need too: `merge-ready` uses `review-loop` and `leaving-pr-comments`, `council` uses `review-loop`, and `file-pr` and `modernize` use `leaving-pr-comments`. Outside T3 Code, `review-loop` and `council` use the CLI skills for their reviewers: `codex`, `claude-cli`, `antigravity-cli`, and `grok-build-cli`.

### Claude Code

```sh
/plugin marketplace add makeavish/vstack
/plugin install personal@makeavish-skills
```

To update after new releases:

```sh
/plugin marketplace update
/plugin update personal@makeavish-skills
```

### Codex

Add this repository as a Codex plugin marketplace, then install the plugin:

```sh
codex plugin marketplace add makeavish/vstack
codex plugin add personal@makeavish-skills
```

## IDs

- **Claude Marketplace ID**: `makeavish-skills`
- **Codex Marketplace ID**: `makeavish-skills`
- **Plugin ID**: `personal`
- **Repository**: `makeavish/vstack`

## Repository Structure

```text
.
├── .agents/
│   └── plugins/
│       └── marketplace.json
├── .claude-plugin/
│   └── marketplace.json
├── plugins/
│   └── personal/
│       ├── .claude-plugin/
│       │   └── plugin.json
│       ├── .codex-plugin/
│       │   └── plugin.json
│       └── skills/
│           ├── antigravity-cli/
│           │   └── SKILL.md
│           ├── claude-cli/
│           │   └── SKILL.md
│           ├── codex/
│           │   └── SKILL.md
│           ├── codex-plan-review/
│           │   └── SKILL.md
│           ├── council/
│           │   └── SKILL.md
│           ├── file-pr/
│           │   └── SKILL.md
│           ├── grok-build-cli/
│           │   └── SKILL.md
│           ├── leaving-pr-comments/
│           │   └── SKILL.md
│           ├── merge-ready/
│           │   └── SKILL.md
│           ├── modernize/
│           │   └── SKILL.md
│           ├── review-loop/
│           │   └── SKILL.md
│           └── writing/
│               ├── evals/
│               │   └── evals.json
│               └── SKILL.md
├── LICENSE
└── README.md
```

## Adding a New Skill

1. Create `plugins/personal/skills/<skill-name>/SKILL.md`
2. Add frontmatter with `name`, `description` (controls auto-trigger), and skill instructions
3. Bump the version in both `plugins/personal/.claude-plugin/plugin.json` and `plugins/personal/.codex-plugin/plugin.json`
4. Update the skill table and any affected installation or structure documentation in this README
5. Run the Claude and Codex plugin validators
6. Reload or reinstall the plugin in the target client

```text
plugins/personal/skills/my-skill/
└── SKILL.md
```

Conventions:
- `name` in frontmatter must exactly match the directory name
- `description` should explain both what the skill does and when it should trigger
- Move reference material into `references/` subdirectory when the SKILL.md gets large

## Credits

The `council`, `file-pr`, `leaving-pr-comments`, `merge-ready`, `modernize`, and `review-loop` skills come from [t3dotgg/tstack](https://github.com/t3dotgg/tstack) by Theo Browne, used under the MIT license. `merge-ready` is adapted from `full-stop` and the skills it builds on, `review-loop` from `sol-loop`, and `council` from tstack's `council` with the reviewer and stopping rules of `review-loop`; the others are adopted with small changes.

## License

MIT. See [LICENSE](./LICENSE).
