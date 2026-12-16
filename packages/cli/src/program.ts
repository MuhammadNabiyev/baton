import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { Command, CommanderError, InvalidArgumentError, Option } from "commander";
import type { ClaudeFormat } from "./bench/agents.js";
import { locateRepo } from "./bench/paths.js";
import { buildReport, loadResults, renderMarkdown } from "./bench/report.js";
import { defaultBenchDeps, runBench, type BenchDeps } from "./bench/runner.js";
import { renderVerify, verifyBench } from "./bench/verify.js";
import { runExec } from "./commands/exec.js";
import { runHook } from "./commands/hook.js";
import { runInit } from "./commands/init.js";
import { runMemories } from "./commands/memories.js";
import { runNote } from "./commands/note.js";
import { runPromote } from "./commands/promote.js";
import { runRecall } from "./commands/recall.js";
import type { Ctx } from "./context.js";
import { CliError, redact } from "./errors.js";
import { KEY_ENV, McpMekoClient, requireApiKey, withDebug, type MekoClient } from "./meko/client.js";
import { MekoApi } from "./meko/api.js";
import { runChild, type RunChildFn } from "./childProcess.js";

export interface CliDeps {
  cwd: string;
  env: NodeJS.ProcessEnv;
  out: (line: string) => void;
  err: (line: string) => void;
  /** Builds the Meko client on first use. Tests pass a fake here. */
  createClient?: (env: NodeJS.ProcessEnv) => MekoClient;
  bench?: BenchDeps;
  /** Whole of stdin, for the hook and for `exec ... -`. */
  readStdin?: () => Promise<string>;
  runChild?: RunChildFn;
  hookTimeoutMs?: number;
}

function positiveInt(value: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) throw new InvalidArgumentError("Expected a positive integer.");
  return parsed;
}

function collect(value: string, previous: string[]): string[] {
  return [...previous, value];
}

async function readAllStdin(): Promise<string> {
  if (process.stdin.isTTY) return "";
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

export interface BuiltProgram {
  program: Command;
  /** Parse and run; resolves with the exit code a command asked for (0 unless `exec` ran a child). */
  run: (argv: string[]) => Promise<number>;
  /** Close the Meko connection if one was opened. Never throws, never waits more than two seconds. */
  dispose: () => Promise<void>;
}

export function buildProgram(deps: CliDeps): BuiltProgram {
  const program = new Command();
  program
    .name("baton")
    .description("One memory for every coding agent, on Meko.")
    .version("0.1.0")
    .option("--debug", "print every Meko call and the shape of its response to stderr")
    .showHelpAfterError()
    .exitOverride()
    .configureOutput({ writeOut: (text) => deps.out(text.replace(/\n$/, "")), writeErr: (text) => deps.err(text.replace(/\n$/, "")) });

  let api: MekoApi | undefined;
  let exitCode = 0;
  const ctx = (): Ctx => {
    const debug = Boolean(program.opts<{ debug?: boolean }>().debug);
    return {
      cwd: deps.cwd,
      env: deps.env,
      debug,
      out: deps.out,
      err: deps.err,
      api: () => {
        if (!api) {
          const base = deps.createClient ? deps.createClient(deps.env) : new McpMekoClient({ apiKey: requireApiKey(deps.env), url: deps.env.BATON_MEKO_URL?.trim() || undefined });
          api = new MekoApi(debug ? withDebug(base, (line) => deps.err(redact(line, deps.env[KEY_ENV]))) : base);
        }
        return api;
      },
    };
  };

  program
    .command("init")
    .description("create a datapack, write .baton.json, add the agent instructions block, print MCP config")
    .option("--name <name>", "datapack name (default: the folder name)")
    .option("--force", "create a new datapack even if .baton.json exists")
    .option("--install-hook", "write the Claude Code recall hook into .claude/settings.json")
    .option("--hook-command <command>", "how the hook starts Baton", "baton hook claude")
    .action((options: { name?: string; force?: boolean; installHook?: boolean; hookCommand?: string }) => runInit(ctx(), options));

  program
    .command("hook")
    .description("hooks for agent tools")
    .command("claude")
    .description("Claude Code UserPromptSubmit hook: recall shared memory for the prompt on stdin and print it as additional context")
    .action(async () => {
      await runHook(ctx(), { readStdin: deps.readStdin ?? readAllStdin, timeoutMs: deps.hookTimeoutMs });
    });

  program
    .command("exec")
    .description("run an agent command with recalled notes put in front of its prompt (for agents without hooks, such as Codex). Write the agent command after --")
    .argument("<command...>", "the agent command; the prompt is its last argument, or - to read it from stdin")
    .option("--task <text>", "search with this text instead of the prompt")
    .option("--datapack <id>", "datapack id (default: BATON_DATAPACK or .baton.json)")
    .option("--agent <name>", "agent id used for the search (default: the command name)")
    .option("--show", "print the recall block before the agent starts")
    .action(async (command: string[], options: { task?: string; datapack?: string; agent?: string; show?: boolean }) => {
      exitCode = await runExec(ctx(), command, options, { readStdin: deps.readStdin ?? readAllStdin, runChild: deps.runChild ?? runChild });
    });

  program
    .command("recall")
    .description("search shared memory and print a compact brief for a task")
    .argument("<task>", "what you are about to do")
    .option("--datapack <id>", "datapack id (default: BATON_DATAPACK or .baton.json)")
    .option("--limit <n>", "maximum results", positiveInt)
    .option("--agent <name>", "agent id used for the search (default: BATON_AGENT or cli)")
    .option("--json", "print normalised results as JSON")
    .action((task: string, options: { datapack?: string; limit?: number; agent?: string; json?: boolean }) => runRecall(ctx(), task, options));

  program
    .command("note")
    .description("save a short note to shared memory")
    .argument("<text>", "what was learned")
    .option("--kind <kind>", "gotcha, decision or convention")
    .option("--why <why>", "why it matters")
    .option("--files <list>", "comma separated files it concerns")
    .option("--agent <name>", "claude, codex or any short name (default: BATON_AGENT or cli)")
    .option("--datapack <id>", "datapack id (default: BATON_DATAPACK or .baton.json)")
    .action((text: string, options: { kind?: string; why?: string; files?: string; agent?: string; datapack?: string }) => runNote(ctx(), text, options));

  program
    .command("memories")
    .description("list every memory in the datapack")
    .option("--json", "print as JSON")
    .option("--datapack <id>", "datapack id (default: BATON_DATAPACK or .baton.json)")
    .option("--all-datapacks", "do not filter by datapack")
    .option("--page-size <n>", "page size", positiveInt)
    .option("--max-pages <n>", "stop after this many pages", positiveInt)
    .action((options: { json?: boolean; datapack?: string; allDatapacks?: boolean; pageSize?: number; maxPages?: number }) => runMemories(ctx(), options));

  program
    .command("promote")
    .description("promote memories to collective memory")
    .argument("[ids...]", "memory ids")
    .option("--all", "promote every memory in the datapack")
    .option("--datapack <id>", "datapack id (default: BATON_DATAPACK or .baton.json)")
    .action((ids: string[], options: { all?: boolean; datapack?: string }) => runPromote(ctx(), ids, options));

  const bench = program.command("bench").description("benchmark agents with and without Meko");

  bench
    .command("run")
    .description("run a coding agent on the fixture tasks and record tokens, commands and pass/fail")
    .addOption(new Option("--agent <agent>", "agent to run").choices(["codex", "claude", "alternate"]).makeOptionMandatory())
    .addOption(new Option("--condition <condition>", "baseline has no Meko, meko adds the MCP server and notes").choices(["baseline", "meko"]).makeOptionMandatory())
    .option("--task <ids>", "T1, T2, T3, a comma list, or all", "all")
    .option("--runs <n>", "runs per task", positiveInt, 1)
    .option("--model <model>", "model name (codex default: gpt-6.1-sol)")
    .option("--dry-run", "print the commands and exit without running anything")
    .option("--keep", "keep each temporary workspace for inspection")
    .option("--timeout-min <n>", "kill an agent run after this many minutes", positiveInt, 20)
    .option("--datapack <id>", "reuse a datapack for the meko condition (default: create a fresh one)")
    .option("--experiment <label>", "label stored with each result")
    .addOption(new Option("--claude-format <format>", "claude output format").choices(["stream-json", "json"]).default("stream-json"))
    .option("--agent-arg <arg>", "extra argument for the agent command, repeatable", collect, [])
    .option("--tmp <dir>", "where temporary workspaces go (default: the OS temp folder)")
    .option("--repo <dir>", "path to the baton repo (default: found from the current folder)")
    .option("--first-run <n>", "number of the first run (to continue an experiment)", positiveInt, 1)
    .option("--no-wait-on-limit", "stop instead of waiting when the agent reports a usage limit")
    .action(
      async (options: {
        firstRun: number;
        waitOnLimit: boolean;
        agent: "codex" | "claude" | "alternate";
        condition: "baseline" | "meko";
        task: string;
        runs: number;
        model?: string;
        dryRun?: boolean;
        keep?: boolean;
        timeoutMin: number;
        datapack?: string;
        experiment?: string;
        claudeFormat: ClaudeFormat;
        agentArg: string[];
        tmp?: string;
        repo?: string;
      }) => {
        const paths = locateRepo(options.repo, deps.cwd);
        await runBench(
          ctx(),
          paths,
          {
            agent: options.agent,
            condition: options.condition,
            task: options.task,
            runs: options.runs,
            model: options.model,
            dryRun: Boolean(options.dryRun),
            keep: Boolean(options.keep),
            timeoutMin: options.timeoutMin,
            datapack: options.datapack,
            experiment: options.experiment,
            claudeFormat: options.claudeFormat,
            agentArgs: options.agentArg,
            tmpRoot: options.tmp ? resolve(deps.cwd, options.tmp) : undefined,
            firstRun: options.firstRun,
            waitOnLimit: options.waitOnLimit,
          },
          deps.bench ?? defaultBenchDeps,
        );
      },
    );

  bench
    .command("report")
    .description("summarise bench/results: prints markdown and writes report.md and report.json for the dashboard")
    .option("--from <path>", "results folder or .jsonl file (default: bench/results)")
    .option("--json <file>", "where to write the JSON (default: <results>/report.json)")
    .option("--md <file>", "where to write the markdown (default: <results>/report.md)")
    .option("--repo <dir>", "path to the baton repo")
    .option("--experiment <labels>", "only rows with these experiment labels (comma list)")
    .action((options: { from?: string; json?: string; md?: string; repo?: string; experiment?: string }) => {
      const paths = locateRepo(options.repo, deps.cwd);
      const source = options.from ? resolve(deps.cwd, options.from) : paths.resultsDir;
      const wanted = options.experiment?.split(",").map((label) => label.trim()).filter(Boolean);
      const rows = loadResults(source).filter((row) => !wanted || wanted.includes(String(row.experiment)));
      if (rows.length === 0) throw new CliError(`No results found in ${source}. Run \`baton bench run\` first.`);
      const report = buildReport(rows);
      const markdown = renderMarkdown(report);
      const jsonPath = options.json ? resolve(deps.cwd, options.json) : join(paths.resultsDir, "report.json");
      mkdirSync(dirname(jsonPath), { recursive: true });
      writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`);
      const mdPath = options.md ? resolve(deps.cwd, options.md) : join(paths.resultsDir, "report.md");
      mkdirSync(dirname(mdPath), { recursive: true });
      writeFileSync(mdPath, markdown);
      deps.out(markdown.trimEnd());
      deps.out(`\nWrote ${mdPath} and ${jsonPath}`);
    });

  bench
    .command("verify")
    .description("prove the fixture traps work and every task fails without its reference solution and passes with it")
    .option("--task <ids>", "limit to some tasks, comma separated")
    .option("--skip-fixture", "skip the fixture trap checks")
    .option("--repo <dir>", "path to the baton repo")
    .action(async (options: { task?: string; skipFixture?: boolean; repo?: string }) => {
      const paths = locateRepo(options.repo, deps.cwd);
      const only = options.task ? options.task.split(",").map((id) => id.trim().toUpperCase()) : undefined;
      const report = await verifyBench(paths, only, !options.skipFixture);
      deps.out(renderVerify(report));
      if (!report.ok) throw new CliError("bench verify found problems.");
    });

  const dispose = async (): Promise<void> => {
    if (!api) return;
    await Promise.race([api.close().catch(() => undefined), new Promise<void>((resolve) => setTimeout(resolve, 2000).unref())]);
  };
  const run = async (argv: string[]): Promise<number> => {
    await program.parseAsync(argv, { from: "user" });
    return exitCode;
  };
  return { program, run, dispose };
}

/** Run the CLI and return the exit code. Never throws. */
export async function runCli(argv: string[], deps: CliDeps): Promise<number> {
  const { run, dispose } = buildProgram(deps);
  const secret = deps.env[KEY_ENV];
  try {
    return await run(argv);
  } catch (error) {
    if (error instanceof CommanderError) {
      return error.exitCode === 0 ? 0 : 1;
    }
    const message = error instanceof Error ? error.message : String(error);
    deps.err(`baton: ${redact(message, secret)}`);
    return 1;
  } finally {
    await dispose();
  }
}
