# Architecture: how Baton uses Meko

Baton is a thin layer between coding agents and one Meko datapack. It has no database and no server of its own. Everything that is remembered lives in Meko. Baton does three jobs:

1. **Read.** Before an agent starts a task, search the datapack for what earlier agents and reviewers learned and put the result in front of the agent.
2. **Write.** After the task, the agent saves a short note to the same datapack, through the Meko MCP server.
3. **Measure.** A benchmark runner repeats the same tasks with and without memory and records tokens, turns and pass rate.

```
  BEFORE THE TASK                                    AFTER THE TASK

  user prompt                                        Claude Code or Codex CLI
      |                                                     |
      v                                                     | memory_add
  +--------------------------+   context_search   +---------v---------+
  | baton hook claude        | -----------------> |                   |
  | baton exec -- codex ...  | <----------------- |   Meko datapack   | <---- memory_add
  +--------------------------+   memories,        |   (one per repo)  |       from the reviewer
      |                          match_quality,   |                   |       (benchmark only)
      | prompt + notes           token_savings    +-------------------+
      v
  Claude Code or Codex CLI

  baton init     -> datapack_create, .baton.json, instruction block, hook
  baton promote  -> memory_promote   (maintainer step, collective memory)
  baton memories -> memory_get_all   (feeds the dashboard)
```

Baton talks to Meko over MCP (streamable HTTP, `https://mcp.mekodata.ai/mcp`, bearer key in the `Authorization` header). The agents talk to the same server themselves for the write path. Both sides therefore see one store.

## What Baton calls in Meko

| Meko tool | Used by | Why |
|---|---|---|
| `datapack_create` | `baton init` | One datapack per repository. Its id goes into `.baton.json` (not a secret). |
| `conversation_create` | every Baton invocation, and every agent that writes a note | Meko 3.x wants a `conversation_id` on almost every call, so each invocation opens one conversation and reuses it. |
| `context_search` | the hook, `baton exec`, `baton recall` | Read path. Returns memories plus `match_quality` and `token_savings`. |
| `memory_add` | agents (through MCP), `baton note`, the benchmark's simulated reviewer | Write path. `metadata` is a JSON string. |
| `memory_get_all` | `baton memories`, `baton promote --all` | List a datapack page by page. Feeds the dashboard. |
| `memory_promote` | `baton promote` | Move chosen memories to collective memory. |

The typed wrapper is `packages/cli/src/meko/api.ts`; response parsing is `packages/cli/src/meko/parse.ts`.

### Datapack per repo

`baton init --name my-project` calls `datapack_create` and writes `{ "datapackId": "...", "name": "..." }` to `.baton.json`. Every later command finds the datapack in this order: `--datapack`, the `BATON_DATAPACK` variable, the nearest `.baton.json` walking up from the working directory. Two agents in the same repo therefore share a datapack without any configuration. The live server also demands a conversation for `datapack_create`, although the published schema marks only `name` as required; Baton opens one first.

### One conversation per invocation

`MekoApi` creates the conversation lazily on the first call and reuses it for the rest of that process (`api.ts`, `conversation()`). The title says what the call was for, for example `baton recall: <the prompt>`, cut to 120 characters, and `agent_id` records which agent it was. For the hook this means one conversation per prompt. For an agent that writes a note it means one conversation per task.

### Recall: `context_search`, `match_quality`, `token_savings`

The request carries `query` (the prompt, whitespace flattened, cut to 1,500 characters), `conversation_id`, `datapack_id`, `limit` (default 8) and `agent_id`. Baton keeps three things from the answer:

- the memories, turned into numbered lines (text, then who wrote it and which files);
- `match_quality`, Meko's own label for how well the memories fit the query (the campaign saw `low`, `mid` and `high`);
- `token_savings.tokens_saved`, Meko's estimate of the tokens saved by sending memories instead of the raw history behind them.

The last two are not used to filter anything. They are logged per run (`matchQuality`, `recallTokensSaved` in the result rows, `BATON_HOOK_LOG` for the hook) and reported next to the measured token counts, so the dashboard can show Meko's estimate beside what the benchmark actually measured. They are different quantities and the docs do not add them together.

The brief handed to the agent is built in `packages/cli/src/recall.ts`, `formatInjection()`. Memories from the `reviewer` agent, or with `kind: review`, are listed first under a heading that says they are binding team rules and must be applied even when the task does not repeat them. Everything else is listed as "Notes from earlier agents (check them against the code before relying on them)". The split exists because of a pilot result: agents did not act on review comments that were listed as one more note, and did act on them once they were phrased as binding team rules. A last line reminds the agent to leave a note when it finishes.

### Write: `memory_add`

Agents write their own notes by calling Meko's MCP tools. Two things tell them to:

- the marked block `baton init` adds to `AGENTS.md` and `CLAUDE.md` (it names the datapack id and the exact fields);
- the reminder line at the end of every recall brief, so the instruction arrives even where `CLAUDE.md` or `AGENTS.md` is not read.

A note is one to three sentences: what was learned, why it matters, which files. The call is `memory_add` with `text`, `conversation_id`, `datapack_id`, the agent's own `agent_id`, and `metadata`. Meko rejects an object for `metadata`; it has to be a JSON string, for example:

```
{"kind":"gotcha","why":"seed file is built by the test script","files":"scripts/test.mjs"}
```

`MekoApi.memoryAdd` does the `JSON.stringify` itself, so Baton's own callers pass a plain object. Agents without MCP can run `baton note "<text>" --kind gotcha --why ... --files a,b --agent codex`, which makes the same call.

Because `agent_id` is stored with each memory, a datapack records who wrote what: `claude`, `codex`, `reviewer`.

### Reviewer memories

In the benchmark a script plays the code reviewer (see [BENCHMARK.md](BENCHMARK.md)). After each run, every hidden check the agent failed that has a comment in `bench/tasks/Tn/review.json` becomes one memory:

```
text:      [review] Code review of "<ticket>" (T2): <comment>
agent_id:  reviewer
metadata:  {"kind":"review","task":"T2","check":"T2.sort-order"}
```

The text names the ticket on purpose, so a later search for the same kind of work finds it. In the baseline condition the same comments are printed and then thrown away. That one difference is what the benchmark compares.

### Promote to collective memory

`baton promote <id...>` or `baton promote --all` calls `memory_promote` with the memory ids and the datapack. `--all` lists the datapack with `memory_get_all` (100 per page) and promotes every memory not already marked as promoted. Promotion is a maintainer decision, not something agents do on their own, and the benchmark does not use it. The point of the step is the path from a team's single repo to memory that other datapacks can draw on; Baton only issues the call and leaves the semantics to Meko.

## Two ways recall reaches the agent

The first pilot showed that asking an agent to "search memory first" does not work: Claude never called `context_search` on its own. So Baton recalls outside the model and the agent only has to read.

### Claude Code: the `UserPromptSubmit` hook

`baton init --install-hook` merges this into `.claude/settings.json` and keeps every other setting (`claudeHook.ts`):

```json
{ "hooks": { "UserPromptSubmit": [ { "hooks": [ { "type": "command", "command": "baton hook claude" } ] } ] } }
```

Before each prompt Claude Code starts `baton hook claude` and writes the hook input as JSON on stdin. The hook (`commands/hook.ts`):

1. reads `prompt` and `cwd`; skips prompts shorter than 3 characters and slash commands;
2. finds the datapack (`BATON_DATAPACK`, else `.baton.json` from `cwd`); stops silently if there is none;
3. runs `context_search` with the prompt;
4. prints `{"hookSpecificOutput":{"hookEventName":"UserPromptSubmit","additionalContext":"<brief>"}}`, which Claude Code adds to the prompt.

### Everything else: `baton exec`

Codex has no prompt hook, so `baton exec` wraps the command (`commands/exec.ts`):

```
baton exec -- codex exec --json "Add a language field to Book"
```

The prompt is the last argument, or stdin when the last argument is `-`. Baton searches with the prompt (or `--task`), builds the same brief, puts it before the prompt under a `Task:` line, then runs the agent with stdin, stdout and stderr passed straight through and returns the agent's exit code. `--show` prints the brief to stderr first. The brief is the same function in both paths, so Claude and Codex are given identical text for identical memories.

In the benchmark runner Codex runs go through the same `recallBrief` and `buildPrompt` functions rather than through the command line.

## Fail-open

Memory must never be the reason a developer cannot work.

- **The hook never blocks.** It races the recall against an 8 second timer (`HOOK_TIMEOUT_MS`). On a timeout, a network error, a Meko error, a missing key or malformed hook input it prints nothing and exits 0, and Claude Code proceeds with the prompt unchanged. `src/index.ts` also calls `process.exit` as soon as output is flushed, so an open connection cannot keep the hook alive.
- **`baton exec` falls back to the original prompt.** If recall fails it writes `recall skipped (<reason>)` to stderr and still runs the agent.
- **Logging is optional and local.** If `BATON_HOOK_LOG` names a file, the hook appends one JSON line per recall (`memories`, `tokens`, `ms`, `matchQuality`, `tokensSaved`) or per error. A failure to write that line is ignored. The benchmark uses it; nothing else does.
- **Tested as a real process.** `packages/cli/test/hook-e2e.test.ts` starts the hook as a child process against a local MCP server and checks four cases: normal recall, unreachable Meko, a Meko that answers too slowly, and no key. In the last three the output is empty and the exit code is 0; the slow case also checks that the hook gives up after about 8 seconds and writes `no answer within 8000 ms` to the log. The first case also checks that the key appears nowhere in the output.
- **The write path is the agent's.** If an agent skips the note, nothing breaks; the next agent just has less to read.

## Key handling

- The Meko key is read only from the `MEKO_API_KEY` environment variable (`requireApiKey` in `meko/client.ts`). Baton never reads it from a file, never writes it to disk and never prints it.
- It is sent only as the `Authorization: Bearer` header of the MCP connection.
- Every error message that could reach a terminal or a log passes through `redact()`, which replaces the key with `[redacted]`. `--debug` prints Meko calls and the shape of responses, not headers.
- The agent configuration refers to the variable and never contains the key: Claude Code's `.mcp.json` uses `Bearer ${MEKO_API_KEY}`, Codex uses `bearer_token_env_var = "MEKO_API_KEY"`. The benchmark's `--dry-run` output shows variable names only.
- In the benchmark's baseline condition the variable is deleted from the agent's environment, so a baseline agent cannot reach Meko even by accident.
- `.baton.json` holds the datapack id, which is not a secret. `.secrets/`, `.env*` and `graft/` are git-ignored.

## Where things are

| Path | What |
|---|---|
| `packages/cli/src/meko/` | MCP client, typed Meko calls, response parsing |
| `packages/cli/src/recall.ts` | brief format, write reminder, `recallBrief` |
| `packages/cli/src/commands/hook.ts`, `exec.ts` | the two recall paths |
| `packages/cli/src/claudeHook.ts`, `agentsBlock.ts` | settings merge, `AGENTS.md` / `CLAUDE.md` block |
| `packages/cli/src/bench/` | runner, reviewer, usage parsing, report |
| `fixture/shelfwise/`, `bench/` | benchmark target, tasks, hidden tests, results |
| `dashboard/` | static dashboard over `report.json` and a memories export |
