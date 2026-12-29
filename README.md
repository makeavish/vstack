# vstack

Personal agent skills for Antigravity, Claude Code, and Codex. Research public sources, reason from first principles, learn through Socratic tutoring, position a product, revise drafts, review code across AI labs, and prepare and maintain pull requests.

## Available Skills

| Skill | Description |
|-------|-------------|
| [antigravity-cli](plugins/personal/skills/antigravity-cli/SKILL.md) | General-purpose Antigravity CLI runner (`agy`, Google's successor to Gemini CLI) — code analysis, refactoring, and automated editing with model/autonomy/sandbox selection. Recommends Gemini 3.8 Flash when available, validates exact model slugs with `agy models`, and supports JSON output on current builds. |
| [claude-cli](plugins/personal/skills/claude-cli/SKILL.md) | General-purpose Claude Code CLI runner (`claude`, `claude -p`) — code analysis, refactoring, reviews, automated editing, background agents, and structured output. Covers Fable 5.1, Opus 5.5, Sonnet 5.5, and Haiku 4.5, with provider-specific alias guidance. Defaults to Opus; multiple Fable instances require explicit cost confirmation. |
| [codex](plugins/personal/skills/codex/SKILL.md) | Runs Codex CLI for code analysis, refactoring, and editing. Defaults to GPT-6.3 Astra (`gpt-6.3-astra`). You can choose another model, sandbox mode, reasoning effort, and fast mode. |
| [council](plugins/personal/skills/council/SKILL.md) | Reviews code, designs, documents, or ideas with three models from three other AI labs. The agent checks disputed claims against evidence and explains each round’s changes, declined suggestions, and open questions. Uses the `review-loop` budget. Only code reviews get scores out of 10. Runs only on request because each round pays for three flagship models and sends the work to three vendors. |
| [file-pr](plugins/personal/skills/file-pr/SKILL.md) | Files a short PR that leads with the problem, summarizes verification, and credits the model and harness. Requires a [GitHub PR artifact](#github-pr-artifacts) for larger changes. Publishes visual diffs, performance reports, and code tours in Markdown or interactive HTML. Can update an artifact on an existing PR. Falls back to REST when GitHub's GraphQL rate limit is exhausted. |
| [first-principles](plugins/personal/skills/first-principles/SKILL.md) | Rethinks a decision when the usual fixes fail or a requirement deserves a second look. Separates facts from assumptions, finds other ways to reach the goal, and proposes a small test before you commit. [Try an example](#first-principles). |
| [grok-build-cli](plugins/personal/skills/grok-build-cli/SKILL.md) | General-purpose Grok Build CLI runner (`grok`, `grok -p`; formerly Cursor CLI) — code analysis, reviews, planning, refactoring, and automated editing with account-specific model discovery, read-only sandboxing, permissions, structured output, and session resume. Suggests Composer, Muse, and Grok models; defaults to Composer. Covers upgrading from the legacy Cursor CLI. |
| [leaving-pr-comments](plugins/personal/skills/leaving-pr-comments/SKILL.md) | Formats comments that an agent posts on GitHub on your behalf: an attribution callout, then a direct reply that leads with the conclusion. |
| [merge-ready](plugins/personal/skills/merge-ready/SKILL.md) | Proves a change, reviews it with `review-loop`, files the PR, follows CI and review bots, and verifies [required artifacts](#github-pr-artifacts) on the latest commit. Keeps tests that meet the repo's testing bar. Leaves merging to you. Every final handoff lists decisions by how hard they are to undo and distinguishes live tests from simulations, even when human approval is pending. |
| [modernize](plugins/personal/skills/modernize/SKILL.md) | Brings an old PR up to date and decides whether it should still exist: recommends modernize, rework, or close, then rebases and pushes only when the PR still belongs. |
| [positioning](plugins/personal/skills/positioning/SKILL.md) | Chooses or critiques a product's market position. Starts with what customers would do without it, identifies who has a reason to switch, and recommends a category and a way to test it. [Try an example](#positioning). |
| [research](plugins/personal/skills/research/SKILL.md) | Checks web sources, compares public discussions, and reads video transcripts. Uses FxTwitter for X posts and direct replies, optional Treg for specialized research, and Aside as a last resort. |
| [review-loop](plugins/personal/skills/review-loop/SKILL.md) | Reviews changes with the latest available Claude Opus by default. When Claude writes the change, GPT reviews it to keep reviews cross-lab. You can name a different reviewer. The agent verifies findings, tracks decisions, and makes the smallest fix for each real problem. The loop runs for up to 3 rounds by default through T3 Code or the reviewer's CLI. Formerly `codex-loop`, it still triggers on "codex loop". |
| [socratic-tutor](plugins/personal/skills/socratic-tutor/SKILL.md) | Starts a lesson when you say “teach me”. Tracks progress, revisits earlier material, and checks mastery. [Fast mode](#socratic-tutor) starts with a worked example and asks at most one question. |
| [writing](plugins/personal/skills/writing/SKILL.md) | Drafts, rewrites, critiques, or helps unblock prose while preserving facts and voice. Uses the audience’s vocabulary, keeps caveats with their claims, and checks for repetitive phrasing across sections. The [blind evaluator](plugins/personal/skills/writing/evals/README.md) checks accuracy and usefulness separately from style. |

## Installation

Plugin version **1.33.0**.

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
npx skills add makeavish/vstack --skill first-principles
npx skills add makeavish/vstack --skill grok-build-cli
npx skills add makeavish/vstack --skill leaving-pr-comments
npx skills add makeavish/vstack --skill merge-ready
npx skills add makeavish/vstack --skill modernize
npx skills add makeavish/vstack --skill positioning
npx skills add makeavish/vstack --skill research
npx skills add makeavish/vstack --skill review-loop
npx skills add makeavish/vstack --skill socratic-tutor
npx skills add makeavish/vstack --skill writing
```

When installing individual skills, include their dependencies. `merge-ready` uses `review-loop`, `file-pr`, and `leaving-pr-comments`. `council` uses `review-loop`. Both `file-pr` and `modernize` use `leaving-pr-comments`. Outside T3 Code, `review-loop` and `council` use the CLI skills for their reviewers (`codex`, `claude-cli`, `antigravity-cli`, and `grok-build-cli`).

### Antigravity

Install `personal` from the [plugin directory](plugins/personal/) on GitHub. Antigravity reads its [native manifest](plugins/personal/.antigravity-plugin/plugin.json) and loads the shared skills.

```sh
agy plugin install https://github.com/makeavish/vstack/tree/main/plugins/personal
agy plugin list
```

To install from a local checkout, run `agy plugin install ./plugins/personal` at the repository root. Both install methods copy the files. Rerun the install command to update them.

In an open Antigravity CLI session, run `/skills reload` and check `/skills` for `personal:research`.

#### Load skills directly from a checkout

[Plugin discovery](https://antigravity.google/docs/customization-discovery/) lets Antigravity read your checkout directly, including uncommitted changes. Run `git pull --ff-only` in the checkout to pick up upstream changes without reinstalling.

1. If you installed a copy of vstack, run `agy plugin uninstall personal`. The installed skills can take precedence over local edits.
2. Add the plugin directory to `~/.gemini/config/plugins.json`. Replace `~/vstack` with your checkout path and preserve any existing entries.

```json
{
  "entries": [
    { "path": "~/vstack/plugins/personal" }
  ]
}
```

Start a new CLI session and check `/skills` for `personal:research`. Select it to verify that its path points into your checkout.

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

### First principles

Try “Our login codes arrive nine minutes after users ask for them. Eight minutes go by before our worker sends the email. We need codes to arrive within two minutes. From first principles, should we pay for priority delivery?”

Even instant delivery would leave an eight-minute wait. `first-principles` helps you find which part of the process to test first. Ask for a **one-page breakdown** to see the goal, facts, assumptions, three ways to reach the goal, and what would change the recommendation.

Run each [test case](plugins/personal/skills/first-principles/evals/evals.json) in a fresh session. Give the agent only the skill text, the prompt and any listed files. File paths start at the skill directory. Keep the expectations separate until you grade the answer. The first two cases swap where the delay happens. The next test should change with it.

### Positioning

Try “We export approved hours to payroll providers. Our homepage says ‘complete payroll platform’ and prospects keep asking if we remit taxes. What comparison are we inviting, and what category should we test?”

“Complete payroll platform” suggests you replace the provider that still handles payroll. `positioning` helps you decide whether “timesheet export for payroll” would set a clearer expectation and how to test it with buyers. Use `writing` when the decision is settled and you want help with the words.

Run each [test case](plugins/personal/skills/positioning/evals/evals.json) in a fresh session with only the skill text and the prompt. Keep the expectations hidden until you grade the answer.

### Research

Version 1.22.0 renames `aside-research` to `research`. The plugin lists it as `personal:research` in Antigravity, Claude Code, and Codex. Update saved prompts and script paths that use the old name.

The [research helper](plugins/personal/skills/research/scripts/research.mjs) runs on Node.js 22+ with no npm dependencies. Public providers receive your search terms, public links, or item IDs. Keep private material out of these requests.

- Keyless lookups work without Aside. When native web search is unavailable, the optional Codex CLI bridge uses an existing ChatGPT allowance for cached searches.
- [FxTwitter](plugins/personal/skills/research/references/sources.md#fxtwitter) reads public X posts, attached Articles and direct replies by default. It sees your IP address and the post ID. The helper sends no X credentials or cookies. Use `"metadataOnly":true` to check a reply parent without passing post text to the agent. For the official X embed, select `"provider":"oembed"`.
- [Treg](plugins/personal/skills/research/references/treg.md) adds public web, news, papers, product reviews, search trends, social posts, jobs, ads and professional lookups. Select `"provider":"treg"` to use fixed `:free` endpoints. Agents on the same Mac can share a dedicated key through the login Keychain. Set `TREG_TOKEN` to override it or to supply the key on other platforms. Treg and its providers receive your lookup inputs. No MCP installation or linked social accounts are needed.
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
│       ├── .antigravity-plugin/
│       │   └── plugin.json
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
│           ├── first-principles/
│           │   ├── evals/
│           │   │   ├── dispatch.csv
│           │   │   └── evals.json
│           │   └── SKILL.md
│           ├── grok-build-cli/
│           │   └── SKILL.md
│           ├── leaving-pr-comments/
│           │   └── SKILL.md
│           ├── merge-ready/
│           │   └── SKILL.md
│           ├── modernize/
│           │   └── SKILL.md
│           ├── positioning/
│           │   ├── evals/
│           │   │   └── evals.json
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
3. Bump the version once per PR in this README and the Antigravity, Claude Code, and Codex manifests under `plugins/personal/`
4. Update the skill table and any affected installation or structure documentation in this README
5. Run `agy plugin validate --strict ./plugins/personal` and the Claude Code and Codex plugin validators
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

The `first-principles` skill adapts the one-page exercise and five questions for testing an assumption from *How to Use First Principles Thinking to Solve Any Problem* (sections 16–17).

The `positioning` skill draws on three readings shared by [Danni Chen](https://x.com/DanniChenGTM/status/2131271936009543846). [Al Ries and Jack Trout](https://ries.com/about/positioning-articles) explain how a buyer's existing associations shape a position. [April Dunford](https://www.aprildunford.com/post/a-quickstart-guide-to-positioning) works from the buyer's alternatives to a market category. [Karl Taeuscher and Michael Lounsbury](https://cmr.berkeley.edu/2026/04/why-highly-innovative-startups-often-present-themselves-in-the-most-generic-ways/) examine when startups have less reason to emphasize novelty to investors.

The `socratic-tutor` skill adapts [Jane Street’s Socratic Tutor](https://github.com/janestreet/agent_skills/tree/45a7e47ad18b692e0df94df5619bc38b482f3d51/socratic-tutor) under the [MIT license](plugins/personal/skills/socratic-tutor/LICENSE.md). Fast mode is a vstack addition.

The `council`, `file-pr`, `leaving-pr-comments`, `merge-ready`, `modernize`, and `review-loop` skills come from [t3dotgg/tstack](https://github.com/t3dotgg/tstack) by Theo Browne, used under the MIT license. `merge-ready` is adapted from `full-stop` and the skills it builds on, `review-loop` from `sol-loop`, and `council` from tstack's `council` with the reviewer and stopping rules of `review-loop`; the others are adopted with small changes.

## License

MIT. See [LICENSE](./LICENSE).
