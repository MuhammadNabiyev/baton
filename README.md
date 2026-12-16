# Baton

One memory for every coding agent.

Baton lets Claude Code and Codex CLI share a single [Meko](https://mekodata.ai) datapack. Before a task, an agent recalls what earlier agents learned. After it, the agent leaves a short note: what it learned, why it matters, which files. The next agent, whichever tool it is, starts with that note instead of rediscovering the same gotcha.

This repo has three parts:

- `packages/cli`: the `baton` command line tool (a Meko MCP client) and the benchmark runner.
- `fixture/shelfwise`: a small TypeScript library-catalog service with repo-specific gotchas, used as the benchmark target.
- `bench`: tasks, hidden acceptance tests, reference solutions and result files.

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

Run the CLI from the repo root with `npm run baton -- <command>`, or build it (`npm run build`) and run `node packages/cli/dist/index.js <command>`. Below, `baton` stands for either.

In the repo you want to share memory for:

```
baton init --name my-project
```

`baton init` creates a datapack, writes `.baton.json` (the datapack id, which is not a secret), adds a marked instruction block to `AGENTS.md` and `CLAUDE.md` (existing content is kept, re-running replaces only the block), and prints the MCP configuration for both agents.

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
```

## How agents use it

The block that `baton init` adds to `AGENTS.md` and `CLAUDE.md` tells the agent to:

1. Call `conversation_create` (Meko needs a conversation for most tools) and keep the returned id.
2. Call `context_search` with the task as the query, the conversation id and the datapack id. Read the result.
3. When done, call `memory_add` with a one to three sentence note and `metadata` as a JSON string, for example `{"kind":"gotcha","why":"...","files":"a.ts,b.ts"}`.

If the MCP tools are not available, the agent can run the CLI instead.

## Commands

| Command | What it does |
|---|---|
| `baton init [--name n] [--force]` | Create the datapack, write `.baton.json`, add the instruction blocks, print MCP config. |
| `baton recall "<task>" [--limit n] [--agent a] [--json]` | Search shared memory and print a compact numbered brief. |
| `baton note "<text>" [--kind gotcha\|decision\|convention] [--why ...] [--files a,b] [--agent claude\|codex]` | Save a note with metadata. |
| `baton memories [--json] [--page-size n]` | List every memory in the datapack, paging through all pages. |
| `baton promote [ids...] [--all]` | Promote memories to collective memory. |
| `baton bench run\|report\|verify` | Benchmark, see below. |

Datapack lookup order: `--datapack`, then `BATON_DATAPACK`, then the nearest `.baton.json`. The agent name defaults to `BATON_AGENT`, then `cli`. Add `--debug` to any command to print each Meko call and the shape of its response to stderr, which is the quickest way to see what the server actually returned.

## Benchmark

The question: does shared memory make agents cheaper and more reliable on a codebase that has habits no README mentions?

`fixture/shelfwise` has four such habits, each found only by trying things:

- The unit tests only work through `node scripts/test.mjs`. Plain `npx vitest run` fails with a missing seed file.
- `src/generated/schema.ts` is rebuilt from `schema/catalog.json`, so a direct edit is silently overwritten.
- Dates go only through `src/lib/time.ts`. A policy check rejects `new Date()`, `Date.now()` and `toLocaleDateString` elsewhere, with a terse message.
- Ids go only through `newId(prefix)` in `src/lib/id.ts`. The policy check rejects `crypto.randomUUID` and `Math.random` ids.

Three tasks, each a short ticket in `bench/tasks/T*/prompt.txt` with hidden tests the agent never sees:

- T1: add a `language` field to Book and include it in `listBooks()`.
- T2: add `overdueLoans(at)`.
- T3: add `createShelf(name)`.

Each run copies the fixture to a temporary folder, commits a baseline, runs the agent headless, then copies in the hidden tests and grades: hidden tests, the existing suite and the policy check must all pass.

Two conditions:

- `baseline`: no Meko, no notes. The Meko key is removed from the agent's environment.
- `meko`: the Meko MCP server is configured and the workspace gets the same instruction block `baton init` writes. Memory accumulates from run to run in one fresh datapack.

```
# see the exact commands first, nothing is run
baton bench run --agent codex --condition baseline --task all --runs 10 --dry-run

baton bench run --agent codex  --condition baseline --task all --runs 10
baton bench run --agent claude --condition baseline --task all --runs 10

# agents alternate claude, codex, claude, ... so notes cross from one tool to the other
baton bench run --agent alternate --condition meko --task all --runs 10

baton bench report
```

`--runs` is per task. Results are appended to `bench/results/<date>.jsonl`, one JSON object per run: agent, condition, task, pass flags, input, cached and output tokens, cost where the agent reports it, shell commands, Meko calls, wall time. `baton bench report` prints a markdown summary (pass rate, median tokens, median shell commands, savings, per task, per agent, learning curve) and writes `bench/results/report.json` for the dashboard.

Token counts come from the agents themselves: Codex `turn.completed` events (summed), and the Claude Code result object. Codex does not report a cost, so cost is only filled for Claude.

Useful options: `--model`, `--timeout-min` (default 20), `--datapack <id>` to reuse a datapack across invocations, `--experiment <label>`, `--keep` to keep the temporary workspaces, `--agent-arg <arg>` to pass an extra flag to the agent, `--claude-format json` for the plain JSON output (then Claude shell commands are not counted).

To check that the benchmark itself is sound, without any agent:

```
npm run bench:verify
```

This proves the fixture behaves as described above, and that for every task the fixture plus the reference solution (`bench/solutions/T*`) plus the hidden tests passes while the fixture plus the hidden tests alone fails.

## Development

```
npm test           # CLI unit tests, then the fixture's own tests
npm run typecheck
npm run build
```

The CLI tests use a fake Meko client and a local MCP server built with the official SDK. They never call the real service.

## License

MIT
