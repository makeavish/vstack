# vstack

Personal Codex and Claude Code agent skills for web research, Socratic tutoring, writing, cross-lab review loops and three-lab council reviews, filing concise pull requests, unattended merge-ready pull requests, pull request upkeep, and working with Claude Code CLI, OpenAI Codex CLI, Google Antigravity CLI, and Grok Build CLI (formerly Cursor CLI).

## Available Skills

| Skill | Description |
|-------|-------------|
| [antigravity-cli](plugins/personal/skills/antigravity-cli/SKILL.md) | General-purpose Antigravity CLI runner (`agy`, Google's successor to Gemini CLI) — code analysis, refactoring, and automated editing with model/autonomy/sandbox selection. Recommends Gemini 3.8 Flash when available, validates exact model slugs with `agy models`, and supports JSON output on current builds. |
| [claude-cli](plugins/personal/skills/claude-cli/SKILL.md) | General-purpose Claude Code CLI runner (`claude`, `claude -p`) — code analysis, refactoring, reviews, automated editing, background agents, and structured output. Covers Fable 5.1, Opus 5.5, Sonnet 5.5, and Haiku 4.5, with provider-specific alias guidance. Defaults to Opus; multiple Fable instances require explicit cost confirmation. |
| [codex](plugins/personal/skills/codex/SKILL.md) | Runs Codex CLI for code analysis, refactoring, and editing. Defaults to GPT-6.3 Astra (`gpt-6.3-astra`). You can choose another model, sandbox mode, reasoning effort, and fast mode. |
| [council](plugins/personal/skills/council/SKILL.md) | Reviews code, designs, documents, or ideas with three models from three other AI labs. The agent checks disputed claims against evidence and explains each round’s changes, declined suggestions, and open questions. Uses the `review-loop` budget. Only code reviews get scores out of 10. Runs only on request because each round pays for three flagship models and sends the work to three vendors. |
| [file-pr](plugins/personal/skills/file-pr/SKILL.md) | Files a short PR that leads with the problem, summarizes verification, and credits the model and harness. Requires a [GitHub PR artifact](#github-pr-artifacts) for larger changes. Publishes visual diffs, performance reports, and code tours in Markdown or interactive HTML. Can update an artifact on an existing PR. Falls back to REST when GitHub's GraphQL rate limit is exhausted. |
| [grok-build-cli](plugins/personal/skills/grok-build-cli/SKILL.md) | General-purpose Grok Build CLI runner (`grok`, `grok -p`; formerly Cursor CLI) — code analysis, reviews, planning, refactoring, and automated editing with account-specific model discovery, read-only sandboxing, permissions, structured output, and session resume. Suggests Composer, Muse, and Grok models; defaults to Composer. Covers upgrading from the legacy Cursor CLI. |
| [leaving-pr-comments](plugins/personal/skills/leaving-pr-comments/SKILL.md) | Formats comments that an agent posts on GitHub on your behalf: an attribution callout, then a direct reply that leads with the conclusion. |
| [merge-ready](plugins/personal/skills/merge-ready/SKILL.md) | Takes a change to a pull request with nobody watching: proves it, reviews it with `review-loop`, files the PR, and babysits CI and review bots. Verifies [required artifacts](#github-pr-artifacts) on the latest commit before handoff. Proof does not have to become a permanent test: a throwaway test is deleted unless it clears the repo's testing bar. Stops when the PR is ready for you to merge and never merges it. The handoff sorts the decisions it made for you by how hard they are to undo. |
| [modernize](plugins/personal/skills/modernize/SKILL.md) | Brings an old PR up to date and decides whether it should still exist: recommends modernize, rework, or close, then rebases and pushes only when the PR still belongs. |
| [research](plugins/personal/skills/research/SKILL.md) | Checks web sources, compares public discussions, and reads video transcripts. Uses free sources and Codex Search first, with dedicated readers for nine sites and Aside as an optional last resort. |
| [review-loop](plugins/personal/skills/review-loop/SKILL.md) | Reviews a change in a loop with a model from a different AI lab than the one doing the work, so the two do not share blind spots: a Claude agent is reviewed by GPT, a GPT agent by Claude, then Gemini or Grok if the first choice is unreachable. The reviewer hunts for problems, the agent judges which are real and which matter, up to 3 rounds by default, a findings ledger, and the smallest fix for each real finding. Proves each fix without adding a test just to satisfy the reviewer. Runs through T3 Code delegation or the reviewer's CLI. Formerly `codex-loop`; still triggers on "codex loop". |
| [socratic-tutor](plugins/personal/skills/socratic-tutor/SKILL.md) | Starts a lesson when you say “teach me”. Tracks progress, revisits earlier material, and checks mastery. [Fast mode](#socratic-tutor) starts with a worked example and asks at most one question. |
| [writing](plugins/personal/skills/writing/SKILL.md) | Drafts, rewrites, critiques, or helps unblock prose while preserving facts and voice. Uses the audience’s vocabulary, keeps caveats with their claims, and checks for repetitive phrasing across sections. The [blind evaluator](plugins/personal/skills/writing/evals/README.md) checks accuracy and usefulness separately from style. |

## Installation

Plugin version **1.26.0**.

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
npx skills add makeavish/vstack --skill council
npx skills add makeavish/vstack --skill file-pr
npx skills add makeavish/vstack --skill grok-build-cli
npx skills add makeavish/vstack --skill leaving-pr-comments
npx skills add makeavish/vstack --skill merge-ready
npx skills add makeavish/vstack --skill modernize
npx skills add makeavish/vstack --skill research
npx skills add makeavish/vstack --skill review-loop
npx skills add makeavish/vstack --skill socratic-tutor
npx skills add makeavish/vstack --skill writing
```

When installing individual skills, include their dependencies. `merge-ready` uses `review-loop`, `file-pr`, and `leaving-pr-comments`. `council` uses `review-loop`. Both `file-pr` and `modernize` use `leaving-pr-comments`. Outside T3 Code, `review-loop` and `council` use the CLI skills for their reviewers (`codex`, `claude-cli`, `antigravity-cli`, and `grok-build-cli`).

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

### Research

Version 1.22.0 renames `aside-research` to `research`. The plugin lists it as `personal:research` in Codex and Claude Code. Update saved prompts and script paths that use the old name.

The [research helper](plugins/personal/skills/research/scripts/research.mjs) runs on Node.js 22+ with no npm dependencies. Public providers receive your search terms, public links, or item IDs. Keep private material out of these requests.

- Keyless lookups work without Aside. When native web search is unavailable, the optional Codex CLI bridge uses an existing ChatGPT allowance for cached searches.
- Monid requires explicit selection and an existing key. It stores inputs and results in run history. The helper checks for a free price and sets `maxCost: 0`.
- Only the [last-resort browser route](plugins/personal/skills/research/references/aside.md) needs the local Aside CLI and browser. A failed public lookup cannot launch it automatically.

See [source selection and examples](plugins/personal/skills/research/references/sources.md). To preview a route locally without contacting a provider, run this from the repository root.

```sh
node plugins/personal/skills/research/scripts/research.mjs <<'JSON'
{"action":"comments","url":"https://news.ycombinator.com/item?id=47603657","dryRun":true}
JSON
```

### Socratic tutor

“Teach me SQL joins” starts a regular lesson with 3–5 diagnostic questions, one at a time. “What is a left join?” gets a direct answer.

**Fast mode is off by default.** Start with “Teach me SQL joins in fast mode” or say “fast mode on” during a lesson. The tutor explains the topic with a worked example, asks at most one question about a new case, then gives feedback and stops. Say “fast mode off” to resume regular tutoring with your progress intact. Each new lesson starts in normal mode.

The example and practice question follow the [Institute of Education Sciences guidance on worked examples and retrieval](https://ies.ed.gov/ncee/wwc/PracticeGuide/1). The one-question limit keeps the lesson short. It doesn’t establish mastery.

### GitHub PR artifacts

`file-pr` and `merge-ready` require at least one [GitHub PR artifact](https://docs.github.com/en/pull-requests/reference/pull-request-artifacts) when requested or when the PR changes **5 or more files** or **200 or more lines** (additions + deletions). Both counts exclude test files, generated files, vendored code, lockfiles, pure renames, and formatting-only changes.

Readers can start with the artifact. It explains the problem, what the PR changes, and why it matters before showing the evidence.

For new reports, both skills prefer self-contained HTML when a visual helps, such as a diagram of a request path or a chart of benchmark results. They check the rendered report and any controls before publishing. Markdown is the default for other reports and supports screenshot and video attachments. Updates keep the original format.

After each push, `merge-ready` checks the full diff again. A required report must match the latest commit and appear in the PR’s Verification section before handoff.

To see the Artifacts tab during the public preview, enable **Pull Request Artifacts** in GitHub's **Feature preview** menu. `file-pr` and `merge-ready` can publish reports through `gh api` or a GitHub MCP server with `pull_request_artifacts` enabled. For Markdown reports with screenshots or videos, install [GitHub's CLI extension](https://github.com/github/gh-pr-artifact) with `gh extension install github/gh-pr-artifact`.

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
│           ├── research/
│           │   ├── agents/
│           │   ├── references/
│           │   ├── scripts/
│           │   ├── tests/
│           │   └── SKILL.md
│           ├── review-loop/
│           │   └── SKILL.md
│           ├── socratic-tutor/
│           │   ├── LICENSE.md
│           │   └── SKILL.md
│           └── writing/
│               ├── evals/
│               │   ├── README.md
│               │   ├── controls.json
│               │   ├── evals.json
│               │   ├── evaluate.py
│               │   └── test_evaluate.py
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

The `socratic-tutor` skill adapts [Jane Street’s Socratic Tutor](https://github.com/janestreet/agent_skills/tree/45a7e47ad18b692e0df94df5619bc38b482f3d51/socratic-tutor) under the [MIT license](plugins/personal/skills/socratic-tutor/LICENSE.md). Fast mode is a vstack addition.

The `council`, `file-pr`, `leaving-pr-comments`, `merge-ready`, `modernize`, and `review-loop` skills come from [t3dotgg/tstack](https://github.com/t3dotgg/tstack) by Theo Browne, used under the MIT license. `merge-ready` is adapted from `full-stop` and the skills it builds on, `review-loop` from `sol-loop`, and `council` from tstack's `council` with the reviewer and stopping rules of `review-loop`; the others are adopted with small changes.

## License

MIT. See [LICENSE](./LICENSE).
