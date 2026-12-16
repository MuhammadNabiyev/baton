# Baton

One memory for every coding agent.

Baton lets Claude Code and Codex CLI share a single [Meko](https://mekodata.ai) datapack. Before a task, Baton recalls what earlier agents and code reviewers learned and puts it in front of the agent. After the task, the agent leaves a short note: what it learned, why it matters, which files. The next agent, whichever tool it is, starts with that note instead of rediscovering the same gotcha or repeating the same review comment.

Entry for ContextCon: Remember Everything (themes 01 "One Memory, Every Coding Agent" and 08 "Do More With Fewer Tokens").

## Results

Claude Code with Sonnet ran three tasks ten times each, with and without Meko: 60 runs on one fixture repo. A run passes only if every hidden check passes, including team conventions that the ticket does not state and that only a code review would have told the agent.

| Median per run | Without memory | With Baton and Meko |
|---|---:|---:|
| Runs that passed everything | 0 of 30 | 27 of 30 |
| Turns | 13 | 7 |
| Shell commands | 5.5 | 3 |
| Total tokens | 365,721 | 311,048 |
| Output tokens | 2,818 | 2,474 |
| Uncached tokens | 19,957 | 21,343 |
| Cost (USD) | 0.1327 | 0.1317 |
| Wall time | 46 s | 39 s |

The three failures with Meko are the first run of each task, before any review comment existed; every later run passed. The baseline cannot pass by design, because it throws the reviewer's comments away, so the pass rate shows that review feedback carries over between runs, not that Sonnet cannot code. Total tokens fall 14.9% because the agent takes fewer turns (7 instead of 13), but cost stays flat: cached tokens dominate a run, and recall adds a few uncached ones. The reviewer is a script, there is one fixture repo, and the statistics cover Sonnet only. Method, per-task tables, the learning curve and all limitations: [docs/BENCHMARK.md](docs/BENCHMARK.md).

- How Baton uses Meko: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Benchmark method and results: [docs/BENCHMARK.md](docs/BENCHMARK.md), raw numbers in `bench/results/report.json`
- Dashboard: DASHBOARD_URL
- Video: VIDEO_URL

## What is in this repo

This repo has three parts:

- `packages/cli`: the `baton` command line tool (a Meko MCP client) and the benchmark runner.
- `fixture/shelfwise`: a small TypeScript library-catalog service with repo-specific gotchas, used as the benchmark target.
- `bench`: tasks, hidden acceptance tests, reviewer comments, reference solutions and result files.

## Setup

Requires Node 22 or newer.

```
npm install
```

Put your Meko API key in the environment. Baton reads it only from `MEKO_API_KEY`, never prints it and never writes it to disk.

```
# PowerShell
$env:MEKO_API_KEY = "<your key>"
# bash
export MEKO_API_KEY=<your key>
```

Install it once: `npm install`, `npm run build`, `npm link --workspace packages/cli` puts `baton` on your PATH (the Claude Code hook calls `baton hook claude`). Without linking, `npm run baton -- <command>` works from the repo root.

In the repo you want to share memory for:

```
baton init --name my-project --install-hook
```

`baton init` creates a datapack, writes `.baton.json` (the datapack id, which is not a secret), adds a marked instruction block to `AGENTS.md` and `CLAUDE.md` (existing content is kept, re-running replaces only the block), and prints the MCP configuration for both agents. With `--install-hook` it also merges the Claude Code recall hook into `.claude/settings.json` and the Meko server into `.mcp.json` (other settings, hooks and servers are kept). Without the flag it prints both snippets so you can paste them yourself.

## Connecting the agents

Claude Code reads `.mcp.json` and expands the key from the environment:

```json
{
  "mcpServers": {
    "meko": {
      "type": "http",
      "url": "https://mcp.mekodata.ai/mcp",
      "headers": { "Authorization": "Bearer ${MEKO_API_KEY}", "User-Agent": "baton/0.1" }
    }
  }
}
```

Codex CLI, in `~/.codex/config.toml`:

```toml
[mcp_servers.meko]
url = "https://mcp.mekodata.ai/mcp"
bearer_token_env_var = "MEKO_API_KEY"
http_headers = { "User-Agent" = "baton/0.1" }
default_tools_approval_mode = "approve"
```

`codex exec` has nobody to ask, so without the last line every Meko tool call is refused as "needs approval".

## How recall reaches the agent

Asking an agent to "search memory first" does not work reliably: in a pilot, Claude never called `context_search` on its own. So Baton does the recall itself, outside the model, and the agent only has to read.

**Claude Code: a hook.** `baton hook claude` is a `UserPromptSubmit` hook. Claude Code passes it the prompt as JSON on stdin; Baton finds `.baton.json` from the working directory, runs `context_search` with the prompt, and prints the notes as `additionalContext`, which Claude Code adds to the prompt. The hook never blocks you: any error, a missing key or a Meko call slower than 8 seconds prints nothing and exits 0. Slash commands and very short prompts are skipped. The settings entry looks like this (this is what `--install-hook` writes):

```json
{
  "hooks": {
    "UserPromptSubmit": [
      { "hooks": [{ "type": "command", "command": "baton hook claude" }] }
    ]
  }
}
```

If `baton` is not on your PATH, pass the full command with `baton init --install-hook --hook-command 'node /path/to/packages/cli/dist/index.js hook claude'`.

**Codex and anything without hooks: `baton exec`.** Write the agent command after `--`. Baton recalls notes for the prompt (the last argument, or stdin when it is `-`), puts them in front of it, and runs the agent with its input and output passed straight through:

```
baton exec -- codex exec --json "Add a language field to Book"
baton exec --task "language field on books" -- codex exec "Fix the thing from the ticket"
```

`--task` only changes what is searched for. If the recall fails, Baton warns on stderr and runs the agent with the prompt unchanged.

**Writing notes back.** The block in `AGENTS.md` and `CLAUDE.md` asks the agent to call `conversation_create` and then `memory_add` at the end of the task, with a one to three sentence note and `metadata` as a JSON string, for example `{"kind":"gotcha","why":"...","files":"a.ts,b.ts"}`. When the hook is installed the block says recall happens automatically; otherwise it also asks the agent to call `context_search` itself. Agents without MCP can run `baton note` instead.

## Commands

| Command | What it does |
|---|---|
| `baton init [--name n] [--force] [--install-hook] [--hook-command c]` | Create the datapack, write `.baton.json`, add the instruction blocks, print MCP config and the hook snippet. |
| `baton hook claude` | Claude Code `UserPromptSubmit` hook. Reads the hook JSON on stdin, prints `additionalContext`. Never fails the prompt. |
| `baton exec [--task t] -- <agent command...>` | Recall notes, put them before the prompt, run the agent. |
| `baton recall "<task>" [--limit n] [--agent a] [--json]` | Search shared memory and print a compact numbered brief. |
| `baton note "<text>" [--kind gotcha\|decision\|convention\|review] [--why ...] [--files a,b] [--agent claude\|codex]` | Save a note with metadata. |
| `baton memories [--json] [--page-size n]` | List every memory in the datapack, paging through all pages. |
| `baton promote [ids...] [--all]` | Promote memories to collective memory. |
| `baton bench run\|report\|verify` | Benchmark, see below. |

Datapack lookup order: `--datapack`, then `BATON_DATAPACK`, then the nearest `.baton.json`. The agent name defaults to `BATON_AGENT`, then `cli`. Add `--debug` to any command to print each Meko call and the shape of its response to stderr, which is the quickest way to see what the server actually returned. Two more variables: `BATON_HOOK_LOG` (a file; the hook appends one JSON line per recall or error, used by the benchmark) and `BATON_MEKO_URL` (override the MCP address, used by the tests).

## Benchmark

The question: does shared memory make agents cheaper and more reliable on a codebase that has habits no README mentions, and on a team that has opinions no code explains?

The results and their limits are in [docs/BENCHMARK.md](docs/BENCHMARK.md). This section is the reference for running it.

There are two kinds of hidden knowledge.

**Traps you can discover by trying.** `fixture/shelfwise` has four, each found only by running things:

- The unit tests only work through `node scripts/test.mjs`. Plain `npx vitest run` fails with a missing seed file.
- `src/generated/schema.ts` is rebuilt from `schema/catalog.json`, so a direct edit is silently overwritten.
- Dates go only through `src/lib/time.ts`. A policy check rejects `new Date()`, `Date.now()` and `toLocaleDateString` elsewhere, with a terse message.
- Ids go only through `newId(prefix)` in `src/lib/id.ts`. The policy check rejects `crypto.randomUUID` and `Math.random` ids.

**Team decisions that are not in the code.** Each task also has conventions the ticket never mentions and no file in the repo records. They are the kind of thing a reviewer says in a pull request. The hidden tests enforce them:

| Task | Ticket | Convention the ticket leaves out |
|---|---|---|
| T1 | Add a `language` field to Book and list it | Only a fixed list of language codes is accepted, anything else throws `ValidationError` with field `language`; codes are stored lowercase. |
| T2 | Add `overdueLoans(at)` | Sorted by due day, then book title; each entry has `daysOverdue` in whole calendar days. |
| T3 | Add `createShelf(name)` | Names are trimmed and unique ignoring case; a duplicate throws `ConflictError`. |

Every hidden test title starts with a check id such as `[T1.lowercase]`. Checks that only restate the ticket are "spec" checks. Checks that enforce a team decision are "convention" checks and have a reviewer comment in `bench/tasks/Tn/review.json`, a map from check id to what a reviewer would write.

### The simulated reviewer

There is no human reviewer in the loop. After each run the runner grades the workspace, and for every hidden check that failed and has a comment in `review.json` it produces that comment, as a reviewer would have left it on the pull request. The comments are printed in the run log in both conditions. What happens next is the whole difference between them:

- `meko`: each comment is saved to Meko with `memory_add`, agent id `reviewer`, metadata `{"kind":"review","task":"T1","check":"T1.lowercase"}`. A later run that touches the same area can recall it.
- `baseline`: the comments are shown and then discarded.

This is a simulation and the results should be read that way. The reviewer is a script reading a fixed file, so it is perfectly consistent and has no opinions beyond what the benchmark author wrote. Real reviews are noisier. The benchmark measures whether recalled review comments change what a later agent does, not whether Baton would find the right comments in a real team's history. Failing a convention check is also not a bug in the agent: the ticket really does not say.

### Conditions and recall

- `baseline`: no Meko, no notes, no hook. The Meko key is removed from the agent's environment.
- `meko`: the Meko MCP server is configured, the workspace gets the same instruction block `baton init --install-hook` writes, and recall is guaranteed. Claude gets the hook through the workspace's `.claude/settings.json` (the runner starts Claude with `--setting-sources project,local`, so the hook comes from the workspace and not from your own settings). Codex gets the brief put in front of its prompt by the runner, using the same code `baton exec` uses. Memory accumulates from run to run in one fresh datapack, including the reviewer comments.

```
# see the exact commands first, nothing is run
baton bench run --agent codex --condition meko --task all --runs 5 --dry-run

baton bench run --agent codex  --condition baseline --task all --runs 5
baton bench run --agent claude --condition baseline --task all --runs 5
baton bench run --agent claude --condition meko --task all --runs 5

# agents alternate claude, codex, claude, ... so notes cross from one tool to the other
baton bench run --agent alternate --condition meko --task all --runs 5

baton bench report
```

`--runs` is per task. Each run copies the fixture to a temporary folder, commits a baseline, runs the agent headless, then copies in the hidden tests and grades: hidden tests, the existing suite and the policy check must all pass. Then the simulated review runs.

### Results

Rows are appended to `bench/results/<date>.jsonl`, one JSON object per run:

- Outcome: `pass`, `hiddenPass`, `suitePass`, `policyPass`, `failedChecks` (check ids), `reviewComments` (how many were produced).
- Cost: `inputTokens`, `cachedTokens`, `uncachedTokens`, `outputTokens`, `totalTokens`, `costUsd`, `turns`, `wallMs`.
- Behaviour: `shellCommands`, `commands` (the commands the agent ran, shortened), `mekoCalls`, `mekoByTool`.
- Recall: `recallMemories` (how many notes came back), `recallTokens` (size of the brief, characters divided by four), `recallMs`, `matchQuality` (Meko's own label), `recallTokensSaved` (Meko's `token_savings` estimate), `recallError`.

The raw agent output of every run is kept in `bench/results/raw/<experiment>-<condition>-<task>-r<run>-<agent>.jsonl` (git-ignored, it can be large). For Claude runs with the hook, the hook's log is saved next to it as `.recall.jsonl`. Token counts come from the agents themselves: Codex `turn.completed` events (summed), and the Claude Code result object. Codex does not report a cost, so cost is only filled for Claude. Shell commands are read from the raw stream: Claude `Bash` tool calls and Codex `command_execution` items.

`baton bench report` prints markdown and writes `bench/results/report.md` and `bench/results/report.json`. For each condition, and for each agent within it, it gives pass rate and the median and mean of uncached tokens, output tokens, total tokens, cost, turns, shell commands and wall time. It then shows the saving of `meko` against `baseline`, a breakdown by task, a recall table (notes recalled, how many runs got at least one, Meko's savings estimate, failed checks per run), and the learning curve: the same numbers by run index, which is where memory should show up as the notes pile up. Rows written by older versions of Baton are read too; missing fields show as `-`.

Useful options: `--model`, `--timeout-min` (default 20), `--datapack <id>` to reuse a datapack across invocations, `--experiment <label>`, `--keep` to keep the temporary workspaces, `--agent-arg <arg>` to pass an extra flag to the agent, `--claude-format json` for the plain JSON output (then Claude shell commands are not counted).

### Checking the benchmark itself

Without any agent:

```
npm run bench:verify
```

This proves, for the fixture and for every task:

- the four traps behave as described above;
- the fixture plus the reference solution (`bench/solutions/Tn`) plus the hidden tests passes every check;
- the fixture plus the hidden tests alone fails;
- a naive solution (`bench/naive/Tn`, which does exactly what the ticket says and nothing more) passes the existing suite, the policy check and every spec check, fails every convention check, and so would draw exactly one reviewer comment per convention.

## Development

```
npm test           # CLI unit tests, then the fixture's own tests
npm run typecheck
npm run build
```

The CLI tests use a fake Meko client, a local MCP server built with the official SDK, and a fake agent for the benchmark runner. They never call the real service. The hook is also tested as a real child process against that local server. The `npm test` run takes about a minute because the runner and verify tests grade real workspaces.

## Built with

Baton was built with AI tools, and this is all of them.

- **Claude Code** with **Claude Opus** and **Claude Sonnet** wrote the CLI, the fixture, the benchmark runner, the tests and these docs, under our direction. Sonnet in Claude Code is also the agent under test in the benchmark.
- **OpenAI Codex CLI** designed and built the dashboard. It is also the second agent for cross-agent use (`baton exec -- codex exec ...`), but it is not in the benchmark statistics.
- **Meko** (Meko Context Engine, over MCP) is the only memory store.
- Local helpers, not part of Baton: Impeccable (design skills, used for the dashboard) and graft (a code graph the agents used to navigate this repo).

Everything else is ordinary: Node 22, TypeScript, the MCP TypeScript SDK, Vitest; React, Vite and Recharts for the dashboard.

## License

MIT
