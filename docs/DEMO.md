# Cross-agent demo: Claude Code, a reviewer, then Codex

A real run on 17 December 2026, recorded by `demo/run-demo.ps1` (outside this repo) on a fresh copy of `fixture/shelfwise`. The transcripts in [docs/demo/](demo/) are the actual output, with PowerShell's stderr wrapping and unrelated local tool lines removed; the Codex session log is shortened to its recall block, its Meko calls and its final message.

| Step | What happened | Transcript |
|---|---|---|
| 1 | `baton init --install-hook` creates the `shelfwise-demo` datapack, the Claude Code hook and `.mcp.json`. | [01-init](demo/01-init.txt) |
| 2 | Claude Code (Sonnet) does the language ticket. The datapack is empty, so it has no team rules. Its own tests pass. | [02-claude](demo/02-claude.txt) |
| 3 | The reviewer's acceptance tests fail 2 checks: unsupported codes are accepted, and codes are not stored lowercase. | [03-review-tests](demo/03-review-tests.txt) |
| 4 | The reviewer saves both rules with `baton note --kind review`. | [04-reviewer-notes](demo/04-reviewer-notes.txt), [05-memories](demo/05-memories.txt) |
| 5 | The change is sent back. Next session, Codex gets the same ticket through `baton exec --show`. The recall block puts both rules in front of the task as binding. Codex writes its own note to Meko over MCP before it finishes. | [06-codex](demo/06-codex.txt) |
| 6 | The same acceptance tests pass on Codex's work: 42 of 42. | [07-codex-tests](demo/07-codex-tests.txt) |
| 7 | The datapack now holds the two review rules and Codex's note for the next agent. | [08-memories-after](demo/08-memories-after.txt) |

One run, not a statistic: the measured comparison is in [BENCHMARK.md](BENCHMARK.md). Claude did not leave a note in this run (it said it had not loaded the Meko tools); in the benchmark runs it did.
