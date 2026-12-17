# Benchmark: does shared memory help a coding agent?

The question: on a codebase that has habits no README mentions, and in a team that has opinions no code explains, does an agent that can recall what earlier agents and reviewers learned do better than one that starts cold?

We ran the same three tasks 10 times each, with and without Meko, using Claude Code with Sonnet. That is 60 runs: 30 baseline and 30 with Meko. All numbers on this page come from `bench/results/report.json`, which `baton bench report --experiment main2` builds from `bench/results/2026-12-17.jsonl`. The rendered tables are in `bench/results/report.md`.

## Result in short

- **Pass rate: 0 of 30 without memory, 27 of 30 with Meko.** "Pass" means every hidden check, the existing test suite and the policy check. The three failures with Meko are the first run of each task, before any reviewer comment had been saved. From the second run of each task on, all 27 runs passed. Read the pass rate with the caveats under "How to read the numbers" and "Limitations": the baseline cannot pass by construction.
- **Less wandering.** Median turns fell from 13 to 7 (-46.2%) and median shell commands from 5.5 to 3 (-45.5%).
- **Fewer tokens in total, not cheaper in dollars.** Median total tokens fell 14.9% (365,721 to 311,048) and output tokens 12.2% (2,818 to 2,474). Median uncached tokens rose 6.9% (19,957 to 21,343). Median cost per run is $0.1327 without memory and $0.1317 with it, a 0.8% difference that we treat as no change.
- **Faster.** Median wall time fell 15.5% (46 s to 39 s).

## Method

### Fixture and tasks

The target is `fixture/shelfwise`, a small TypeScript library-catalog service (books, shelves, loans). It was written for this benchmark. It contains two kinds of hidden knowledge.

**Traps an agent can discover by trying (G1 to G4).** Each is found only by running something:

| Id | Trap |
|---|---|
| G1 | Unit tests work only through `node scripts/test.mjs`. Plain `npx vitest run` fails with a missing seed file. |
| G2 | `src/generated/schema.ts` is rebuilt from `schema/catalog.json`, so a direct edit is silently overwritten. |
| G3 | Dates go only through `src/lib/time.ts`. A policy check rejects `new Date()`, `Date.now()` and `toLocaleDateString` elsewhere, with a terse message. |
| G4 | Ids go only through `newId(prefix)` in `src/lib/id.ts`. The policy check rejects `crypto.randomUUID` and `Math.random` ids. |

**Team conventions that no file records.** Each task has two. The ticket does not mention them. The hidden tests enforce them. They are the kind of thing a reviewer writes on a pull request.

| Task | Ticket | Conventions the ticket leaves out |
|---|---|---|
| T1 | Add a `language` field to Book and list it | Only a fixed list of language codes is accepted, anything else throws `ValidationError` with field `language` (`T1.supported-languages`). Codes are stored lowercase (`T1.lowercase`). |
| T2 | Add `overdueLoans(at)` | Sorted by due day, then book title (`T2.sort-order`). Each entry has `daysOverdue` in whole calendar days, computed from `formatDay` days (`T2.days-overdue`). |
| T3 | Add `createShelf(name)` | Names are trimmed (`T3.trimmed`) and unique ignoring case, a duplicate throws `ConflictError` (`T3.unique-name`). |

Each task also has "spec" checks that only restate the ticket. Every hidden test title starts with a check id such as `[T1.lowercase]`. A run passes only when every hidden check, the existing suite and the policy check pass.

`baton bench verify` checks the benchmark itself, without any agent: the four traps behave as described; the reference solution passes every check; the hidden tests alone fail on the untouched fixture; and a naive solution that does exactly what the ticket says passes the suite, the policy check and every spec check but fails every convention check, so it would draw exactly one reviewer comment per convention.

### The simulated reviewer

There is no human in the loop. After each run the runner grades the workspace. For every failed hidden check that has an entry in `bench/tasks/Tn/review.json`, it produces that comment, as a reviewer would have left it on the pull request. The comments are printed in the run log in both conditions. What happens next is the whole difference:

- With Meko, each comment is saved with `memory_add`, agent id `reviewer`, metadata `{"kind":"review","task":"T1","check":"T1.lowercase"}`. Later runs can recall it.
- In the baseline, the comments are shown and thrown away.

### What "baseline" and "meko" mean

| | baseline | meko |
|---|---|---|
| Meko MCP server | not configured, tool not allowed | configured |
| Meko key | removed from the agent's environment | present |
| Recall | none | `UserPromptSubmit` hook (`baton hook claude`) from the workspace's `.claude/settings.json` |
| Notes | none | agents may write with `memory_add`; reviewer comments are saved |
| Memory across runs | none | one fresh datapack, grows during the campaign |

The agent tool set is the same in both: Bash, Edit, Write, Read, Glob, Grep. The meko condition adds the Meko MCP tools.

### Isolation

- **No leakage from the owner's setup.** Claude runs with `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`, which stops it reading any CLAUDE.md, and with `--setting-sources project,local --strict-mcp-config --no-session-persistence`. Without the first flag, a global CLAUDE.md on the machine leaked into both conditions. A side effect: Claude does not read the `CLAUDE.md` block Baton writes into the workspace, so in the meko condition the instruction to leave a note reaches it through the hook's reminder line instead.
- **Fresh workspace per run.** Each run copies the fixture to a temporary folder and commits a baseline. The agent works there. Afterwards the harness files are restored from the original fixture, the hidden tests are copied in, and the workspace is graded. A run cannot see an earlier run's files.
- **Fresh datapack.** The meko condition created a new, empty datapack for the campaign. Nothing from the pilots was in it.
- **Round-robin order.** Runs go task by task, run by run (T1, T2, T3, then T1 again), so memory written in round n is available in round n + 1. Baseline has no memory, so its order does not matter; it ran as two processes (runs 1 to 5 and 6 to 10) alongside the meko process. Three processes ran at the same time.
- **Counts come from the agents.** Token counts, turns and cost come from Claude Code's own result stream. Shell commands are counted from `Bash` tool calls in that stream.

### Usage limits, and the discarded first campaign

Claude Code stops with a message such as "You've hit your 5-hour limit, resets 2:40am". The first full campaign (experiment `main`) hit that limit part-way. The runner of the time treated the message as the agent's output: it graded an untouched workspace, recorded a failed run, and, in the meko condition, saved reviewer comments to Meko for work the agent never did. The archived file `bench/results/pilots/2026-12-17-pilots-and-limit-hit.jsonl` holds 60 `main` rows, of which 50 are the limit message recorded as a failure. The other 10 look normal, but the datapack by then contained comments from runs that never happened, so we discarded the whole campaign rather than pick rows by hand.

The runner now detects the message in the tail of the agent's output, never grades it, never lets the reviewer learn from it, waits until the stated reset time plus a short margin (30 minutes when no time is given) and retries the same run in a clean workspace. With `--no-wait-on-limit` it stops instead and prints how to continue (`--first-run N`). The replacement campaign `main2` ran with a new datapack and did not hit the limit. The same file also holds nine earlier pilot runs. They are why the benchmark looks as it does:

1. Agents never called `context_search` on their own, so recall moved out of the model into the hook and `baton exec`.
2. The discoverable traps were too easy to separate the conditions, so the team conventions and the reviewer were added.
3. Agents ignored review comments listed as ordinary notes, so recalled review comments are now framed as binding team rules.

None of the pilot rows are in the results below.

### Commands

```
baton bench run --agent claude --condition meko     --task all --runs 10 --model sonnet --experiment main2
baton bench run --agent claude --condition baseline --task all --runs 5  --model sonnet --experiment main2
baton bench run --agent claude --condition baseline --task all --runs 5  --first-run 6 --model sonnet --experiment main2
baton bench report --experiment main2
```

`--dry-run` prints every agent command without running anything. The raw output of each run is kept in `bench/results/raw/` (git-ignored, large).

## Results

Cells show median (mean). Wall time is in seconds. "Uncached tokens" is input not served from the prompt cache plus output. "Total tokens" is all input, cached or not, plus output.

### Baseline vs Meko

| | Runs | Pass | Uncached tokens | Output tokens | Total tokens | Cost USD | Turns | Shell cmds | Wall |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| baseline | 30 | 0% | 19,957 (20,352) | 2,818 (2,789) | 365,721 (379,962) | 0.133 (0.134) | 13 (13.9) | 5.5 (5.8) | 46 (51)s |
| meko | 30 | 90% | 21,343 (21,458) | 2,474 (2,597) | 311,048 (309,168) | 0.132 (0.13) | 7 (8.9) | 3 (2.7) | 39 (39)s |

### By task

| | Runs | Pass | Uncached tokens | Output tokens | Total tokens | Cost USD | Turns | Shell cmds | Wall |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| T1 baseline | 10 | 0% | 20,692 (22,145) | 2,439 (2,747) | 321,918 (362,233) | 0.128 (0.139) | 11 (12.9) | 4.5 (5.2) | 34 (45)s |
| T1 meko | 10 | 90% | 22,914 (22,958) | 2,378 (2,372) | 294,838 (314,424) | 0.133 (0.135) | 7 (7.3) | 3 (3.3) | 39 (39)s |
| T2 baseline | 10 | 0% | 18,062 (18,768) | 2,741 (2,724) | 366,497 (359,858) | 0.127 (0.126) | 12 (12.9) | 6 (6.1) | 49 (56)s |
| T2 meko | 10 | 90% | 21,382 (21,647) | 2,773 (2,912) | 312,425 (314,955) | 0.133 (0.134) | 7 (9.4) | 3 (2.7) | 41 (42)s |
| T3 baseline | 10 | 0% | 20,088 (20,144) | 3,048 (2,895) | 385,791 (417,794) | 0.139 (0.138) | 17.5 (15.9) | 5.5 (6) | 46 (52)s |
| T3 meko | 10 | 90% | 20,165 (19,769) | 2,602 (2,507) | 321,979 (298,126) | 0.124 (0.122) | 10.5 (10.1) | 2 (2.1) | 37 (36)s |

The same direction holds in each task for turns, shell commands and total tokens, and each task has 9 of 10 passes with Meko and none without. Cost does not follow: it is higher with Meko in T1 and T2 and lower in T3. Median uncached tokens are higher with Meko in all three tasks, only slightly so in T3.

### Recall

| | Runs | Memories recalled | Runs with a hit | Recall tokens | Meko tokens saved | Failed checks per run |
|---|---:|---:|---:|---:|---:|---:|
| baseline | 30 | - | - | - | - | 2 (1.9) |
| meko | 30 | 8 (7.5) | 97% | 835 (798) | 8,400 (8,448) | 0 (0.2) |

"Memories recalled" is capped at 8 by the search limit, which the median reaches. "Runs with a hit" means Meko returned at least one memory, not that it was relevant: in the first run of each task, Meko labelled the match `low`. "Recall tokens" is the size of the brief put in front of the agent, estimated as characters divided by four. "Meko tokens saved" is Meko's own estimate from `token_savings`, not something we measured. "Failed checks per run" counts hidden checks.

### Learning curve

Each row pools the n-th run of each of the three tasks, so every row has three runs. For the baseline, position follows the time order of the runs, which carries no meaning because the baseline has no memory.

**With Meko**

| Run # | Runs | Pass | Median uncached tokens | Median total tokens | Median shell cmds | Mean failed checks |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 3 | 0% | 21,337 | 389,080 | 5 | 2 |
| 2 | 3 | 100% | 21,348 | 314,263 | 2 | 0 |
| 3 | 3 | 100% | 24,154 | 279,373 | 3 | 0 |
| 4 | 3 | 100% | 23,424 | 345,862 | 2 | 0 |
| 5 | 3 | 100% | 18,982 | 258,460 | 2 | 0 |
| 6 | 3 | 100% | 20,553 | 310,302 | 3 | 0 |
| 7 | 3 | 100% | 19,777 | 261,790 | 3 | 0 |
| 8 | 3 | 100% | 22,076 | 274,835 | 3 | 0 |
| 9 | 3 | 100% | 22,001 | 313,055 | 3 | 0 |
| 10 | 3 | 100% | 21,270 | 298,365 | 3 | 0 |

**Baseline**

| Run # | Runs | Pass | Median uncached tokens | Median total tokens | Median shell cmds | Mean failed checks |
|---:|---:|---:|---:|---:|---:|---:|
| 1 | 3 | 0% | 21,496 | 384,171 | 4 | 2 |
| 2 | 3 | 0% | 22,081 | 340,512 | 4 | 2 |
| 3 | 3 | 0% | 19,728 | 359,484 | 6 | 1.67 |
| 4 | 3 | 0% | 18,019 | 440,232 | 8 | 2 |
| 5 | 3 | 0% | 19,729 | 363,676 | 7 | 1.67 |
| 6 | 3 | 0% | 19,502 | 331,867 | 5 | 2 |
| 7 | 3 | 0% | 22,210 | 339,790 | 3 | 2 |
| 8 | 3 | 0% | 19,207 | 443,996 | 8 | 1.67 |
| 9 | 3 | 0% | 21,253 | 339,098 | 5 | 2 |
| 10 | 3 | 0% | 20,159 | 375,563 | 6 | 1.67 |

With Meko the curve is a step, not a slope. Run 1 fails both checks in all three tasks, exactly like the baseline: no review comment exists yet. From run 2 on every run passes and the mean failed checks is 0. Token medians after the step wander between 258,460 and 345,862 total tokens with no further trend; with three runs per point that is noise. The baseline stays at 0% with 1.67 to 2 failed checks per run throughout.

## How to read the numbers

**The pass rate is a design effect, and it is the point.** The conventions are not in the tickets and the baseline discards the reviewer's comments, so a baseline agent has no way to learn them, however good it is. Every baseline run passed all spec checks, the existing suite and the policy check; only convention checks failed, 1.9 on average. The 0% therefore does not say Sonnet cannot write these features. It says that a correction given once in review is lost the next time, and that with Meko it is not. The three failures with Meko are the cost of the first review.

**Turns and shell commands show where the saving comes from.** With the notes and rules in front of it, the agent runs fewer commands to find out how the repo works and does not rebuild a decision it was told. We did not run an ablation (agent notes only, reviewer rules only), so we cannot say how much of the drop comes from which kind of memory.

**Cost barely moves, because cached tokens dominate.** A median baseline run reads 365,721 tokens in total, of which only 19,957 are uncached input plus output. The rest is the conversation being re-read from the prompt cache on every turn, which is billed at a fraction of the normal price. Meko cuts turns, so it cuts those re-reads (total tokens down 14.9%), but it also adds uncached tokens: the recall brief (median 835 tokens), probably the Meko tool definitions the agent has to load (we did not isolate that), and the calls to write a note. The two roughly cancel in dollars. If you price by uncached tokens, Baton is slightly worse (+6.9%). If you price by turns, time and finished work, it is clearly better. We report all of them.

## Limitations

- **One fixture, three tasks.** `shelfwise` is small and written by us, and so are its traps and conventions. A real repository has far more hidden knowledge, most of it irrelevant to any one task, so recall precision would matter more there than it does here. We have 10 runs per task and condition and did not run a significance test; the pass-rate difference is large, the token differences are small next to the spread between runs, and the cost difference is not distinguishable from zero.
- **The reviewer is synthetic.** It is a script reading a fixed file. Its comments were written by us, one per hidden check, and they describe the check closely, so recalling one is close to being handed the test. Real review comments are vaguer and do not map one to one onto future work. The benchmark measures whether recalled review feedback changes what a later agent does, not whether Baton would find the right comment in a real team's history.
- **The traps cost turns, not outcomes.** Every run in both conditions passed the suite and the policy check, so G1 to G4 never decided a result. They show up only in the turn and shell-command counts, and we cannot separate them from the effect of the conventions.
- **Sonnet only, through Claude Code.** The statistics cover one model. The result rows record the model alias `sonnet`, not a resolved version. Cost is as reported by Claude Code.
- **Codex is not in the statistics.** Codex on our machine always loads a global `~/.codex/AGENTS.md` that we could not switch off, so a Codex baseline would not be clean. Codex is used in the recorded cross-agent demo instead ([DEMO.md](DEMO.md)): started through `baton exec`, it received the two review rules saved after Claude Code's attempt and passed all 42 tests. That is one run, not a measured result.
- **The recall wording was tuned on the same tasks.** The "binding team rules" framing came from pilot runs of T1 to T3. There are no held-out tasks.
- **Notes can be wrong.** Agent-written notes are not verified. In one pilot an agent found that an earlier note named a helper that did not exist and wrote a correction. The brief tells agents to check notes against the code, and Baton does not check them itself.
- **Wall time is noisy.** Three processes ran at once on one machine, and the meko times include the recall call.
- **Cold start.** Memory only helps once someone has written something down. The first run of each task gained nothing.

## Reproduce

```
npm install
npm run bench:verify                         # checks the benchmark itself, no agent, no Meko
baton bench run --dry-run --agent claude --condition meko --task all --runs 10
baton bench report --experiment main2        # rebuilds report.md and report.json from the result rows
```

A real run needs `MEKO_API_KEY` in the environment and the `claude` CLI logged in. See the [README](../README.md) for setup.
