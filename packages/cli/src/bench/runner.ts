import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderBlock } from "../agentsBlock.js";
import { mergeHookSettings, SETTINGS_FILE } from "../claudeHook.js";
import type { Ctx } from "../context.js";
import { CliError, redact } from "../errors.js";
import { KEY_ENV, requireApiKey } from "../meko/client.js";
import { buildPrompt, recallBrief } from "../recall.js";
import { buildCommand, DEFAULT_CODEX_MODEL, displayCommand, type AgentCommand, type ClaudeFormat } from "./agents.js";
import type { RepoPaths } from "./paths.js";
import { reviewComments, reviewMemoryText, type ReviewComment } from "./review.js";
import { selfHookCommand } from "./selfCommand.js";
import { spawnAgent, type AgentOutcome, type SpawnAgentFn } from "./spawn.js";
import { loadTask, resolveTaskIds, type Task } from "./tasks.js";
import type { AgentName, Condition, ParsedUsage, RunResult } from "./types.js";
import { parseClaudeOutput, parseCodexJsonl } from "./usage.js";
import { createWorkspace, gradeWorkspace, installHidden, removeWorkspace, restoreHarness } from "./workspace.js";

export interface BenchRunOptions {
  agent: AgentName | "alternate";
  condition: Condition;
  task: string;
  runs: number;
  model?: string;
  dryRun: boolean;
  keep: boolean;
  timeoutMin: number;
  /** Number given to the first run, so an interrupted experiment can be continued. Default 1. */
  firstRun?: number;
  /** When the agent says its usage limit is reached: wait for the reset and retry (default), or stop. */
  waitOnLimit?: boolean;
  datapack?: string;
  experiment?: string;
  claudeFormat: ClaudeFormat;
  agentArgs: string[];
  tmpRoot?: string;
  /** How Claude's hook starts Baton. Default: this same CLI. */
  hookCommand?: string;
}

export interface BenchDeps {
  spawnAgent: SpawnAgentFn;
  sleep?: (ms: number) => Promise<void>;
  now: () => Date;
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

const LIMIT_PATTERN = /(hit your [^\n"]*limit|usage limit|rate limit reached|quota exceeded)[^\n"]*/i;

/** Detects "You've hit your 5-hour limit, resets 2:40am" style messages and how long to wait for the reset. */
export function usageLimit(outcome: Pick<AgentOutcome, "stdout" | "stderr">, now = new Date()): { message: string; waitMs: number } | null {
  // Only the tail: the agent's own final message, not file contents it may have read during the run.
  const text = `${outcome.stdout.slice(-2500)}\n${outcome.stderr.slice(-2500)}`;
  const match = LIMIT_PATTERN.exec(text);
  if (!match) return null;
  const message = match[0].replace(/\\u[0-9a-f]{4}/gi, " ").slice(0, 160);
  const reset = /resets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i.exec(match[0]);
  let waitMs = 30 * 60_000;
  if (reset) {
    let hour = Number(reset[1]) % 12;
    if (!reset[3]) hour = Number(reset[1]);
    else if (reset[3].toLowerCase() === "pm") hour += 12;
    const at = new Date(now);
    at.setHours(hour, Number(reset[2] ?? 0), 0, 0);
    if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
    waitMs = at.getTime() - now.getTime() + 3 * 60_000;
  }
  return { message, waitMs: Math.min(Math.max(waitMs, 60_000), 6 * 60 * 60_000) };
}

export const defaultBenchDeps: BenchDeps = { spawnAgent, now: () => new Date() };

export interface PlannedRun {
  seq: number;
  agent: AgentName;
  task: Task;
  run: number;
}

/**
 * Round-robin over tasks, run by run, so memory written by round n is there for round n + 1.
 * In "alternate" mode the agent flips with every step, and also from one round to the next for the same task.
 */
export function planRuns(tasks: Task[], runs: number, agent: AgentName | "alternate", firstRun = 1): PlannedRun[] {
  const plan: PlannedRun[] = [];
  for (let run = firstRun; run < firstRun + runs; run += 1) {
    tasks.forEach((task, index) => {
      const chosen: AgentName = agent === "alternate" ? ((run - 1 + index) % 2 === 0 ? "claude" : "codex") : agent;
      plan.push({ seq: plan.length + 1, agent: chosen, task, run });
    });
  }
  return plan;
}

export function totals(usage: ParsedUsage): Pick<RunResult, "totalTokens" | "uncachedTokens"> {
  if (usage.inputTokens === null && usage.outputTokens === null) return { totalTokens: null, uncachedTokens: null };
  const input = usage.inputTokens ?? 0;
  const output = usage.outputTokens ?? 0;
  return { totalTokens: input + output, uncachedTokens: input - (usage.cachedTokens ?? 0) + output };
}

function errorSummary(agent: AgentName, outcome: { exitCode: number | null; stderr: string; timedOut: boolean }, usage: ParsedUsage): string | null {
  if (outcome.timedOut) return "timed out";
  if (usage.errors.length > 0) return usage.errors.join(" | ").slice(0, 500);
  if (outcome.exitCode !== 0) {
    const lines = outcome.stderr.trim().split(/\r?\n/).filter(Boolean);
    return `${agent} exited with ${String(outcome.exitCode)}${lines.length > 0 ? `: ${lines.slice(-3).join(" / ")}` : ""}`.slice(0, 500);
  }
  return null;
}

const two = (value: number) => String(value).padStart(2, "0");

/** Local calendar day, so the file name matches the day the owner ran the benchmark. */
function dayStamp(date: Date): string {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

function experimentName(date: Date): string {
  return `exp-${dayStamp(date).replace(/-/g, "")}-${two(date.getHours())}${two(date.getMinutes())}`;
}

interface RecallRecord {
  memories: number | null;
  tokens: number | null;
  ms: number | null;
  matchQuality: string | null;
  tokensSaved: number | null;
  error: string | null;
}

const NO_RECALL: RecallRecord = { memories: null, tokens: null, ms: null, matchQuality: null, tokensSaved: null, error: null };

/** What Claude's hook wrote to BATON_HOOK_LOG during the run: the first recall, or the first error. */
export function readHookLog(file: string): RecallRecord {
  if (!existsSync(file)) return { ...NO_RECALL, error: "the recall hook never ran (no log written)" };
  const events = readFileSync(file, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line) as Record<string, unknown>;
      } catch {
        return {};
      }
    });
  const recall = events.find((event) => event.event === "recall");
  if (recall) {
    const num = (value: unknown) => (typeof value === "number" ? value : null);
    return {
      memories: num(recall.memories),
      tokens: num(recall.tokens),
      ms: num(recall.ms),
      matchQuality: typeof recall.matchQuality === "string" ? recall.matchQuality : null,
      tokensSaved: num(recall.tokensSaved),
      error: null,
    };
  }
  const failure = events.find((event) => event.event === "error");
  return { ...NO_RECALL, error: typeof failure?.message === "string" ? `hook: ${failure.message}` : "the recall hook wrote no recall event" };
}

export async function runBench(ctx: Ctx, paths: RepoPaths, options: BenchRunOptions, deps: BenchDeps = defaultBenchDeps): Promise<RunResult[]> {
  if (!Number.isInteger(options.runs) || options.runs < 1) throw new CliError("--runs must be a positive integer.");
  const tasks = resolveTaskIds(paths, options.task).map((id) => loadTask(paths, id));
  const plan = planRuns(tasks, options.runs, options.agent, options.firstRun ?? 1);
  const experiment = options.experiment ?? experimentName(deps.now());
  const tmpRoot = options.tmpRoot ?? join(tmpdir(), "baton-bench");
  const modelFor = (agent: AgentName): string | null => options.model ?? (agent === "codex" ? DEFAULT_CODEX_MODEL : null);
  const hookCommand = options.hookCommand ?? selfHookCommand(paths);

  let datapackId = options.datapack;
  if (options.condition === "meko" && !datapackId) {
    if (options.dryRun) {
      datapackId = "<new-datapack-id>";
    } else {
      requireApiKey(ctx.env);
      datapackId = await ctx.api().createDatapack(`baton-bench-${experiment}`);
      ctx.out(`Created datapack ${datapackId} for experiment ${experiment}`);
    }
  } else if (options.condition === "meko" && !options.dryRun) {
    requireApiKey(ctx.env);
  }

  const packId = datapackId;
  const results: RunResult[] = [];
  const resultsFile = join(paths.resultsDir, `${dayStamp(deps.now())}.jsonl`);
  const rawDir = join(paths.resultsDir, "raw");
  if (!options.dryRun) mkdirSync(rawDir, { recursive: true });

  for (const item of plan) {
    const label = `[${item.seq}/${plan.length}] agent=${item.agent} condition=${options.condition} task=${item.task.id} run=${item.run}`;
    const runName = `${experiment}-${options.condition}-${item.task.id}-r${item.run}-${item.agent}`;
    const runDir = join(tmpRoot, runName);
    const workDir = join(runDir, "ws");
    const meko = options.condition === "meko" && packId !== undefined;
    const hookLog = join(runDir, "recall.jsonl");
    const claudeHook = meko && item.agent === "claude";

    // Codex has no prompt hook, so the runner does what `baton exec` does: recall, then put the notes in front of the task.
    let prompt = item.task.prompt;
    let recall: RecallRecord = NO_RECALL;
    if (meko && item.agent === "codex" && !options.dryRun) {
      try {
        const outcome = await recallBrief(ctx.api(), { query: item.task.prompt, datapackId: packId, agentId: "codex" });
        prompt = buildPrompt(item.task.prompt, outcome);
        recall = { memories: outcome.memories, tokens: outcome.tokens, ms: outcome.ms, matchQuality: outcome.matchQuality ?? null, tokensSaved: outcome.tokensSaved ?? null, error: null };
      } catch (error) {
        recall = { ...NO_RECALL, error: redact(error instanceof Error ? error.message : String(error), ctx.env[KEY_ENV]).slice(0, 300) };
      }
    }

    const command: AgentCommand = buildCommand({
      agent: item.agent,
      condition: options.condition,
      prompt,
      workDir,
      runDir,
      env: ctx.env,
      model: options.model,
      claudeFormat: options.claudeFormat,
      extraArgs: options.agentArgs,
      extraEnv: claudeHook ? { BATON_HOOK_LOG: hookLog } : undefined,
    });

    if (options.dryRun) {
      ctx.out(label);
      ctx.out(`  workspace: ${workDir}`);
      ctx.out(`  $ ${displayCommand(command)}`);
      if (command.stdin !== undefined) ctx.out(`  stdin: ${JSON.stringify(command.stdin)}`);
      if (meko) ctx.out(`  workspace gets AGENTS.md, CLAUDE.md and .baton.json for datapack ${datapackId}`);
      if (claudeHook) ctx.out(`  recall: ${SETTINGS_FILE} hook, command: ${hookCommand}`);
      if (meko && item.agent === "codex") ctx.out("  recall: Baton recall block fetched from Meko and put in front of the task (same code as `baton exec`)");
      ctx.out(`  then: hidden tests + suite + policy; failed convention checks become reviewer comments${meko ? ", saved to Meko" : ", discarded"}`);
      ctx.out(`  results: ${resultsFile}, raw output: ${join(rawDir, `${runName}.jsonl`)}`);
      continue;
    }

    ctx.out(label);
    const block = meko ? `${renderBlock(packId, "automatic")}\n` : undefined;
    const extraFiles: Record<string, string> = {};
    if (block) {
      extraFiles["AGENTS.md"] = block;
      extraFiles["CLAUDE.md"] = block;
      extraFiles[".baton.json"] = `${JSON.stringify({ datapackId: packId, name: runName }, null, 2)}\n`;
    }
    if (claudeHook) extraFiles[SETTINGS_FILE] = mergeHookSettings(undefined, hookCommand);
    createWorkspace({ fixtureDir: paths.fixtureDir, destDir: workDir, nodeModulesDir: paths.nodeModulesDir, extraFiles });

    let outcome: AgentOutcome = await deps.spawnAgent(command, options.timeoutMin * 60_000);
    // A usage limit is not a result. Never grade it, never let the reviewer learn from it: wait and retry, or stop.
    for (let limit = usageLimit(outcome); limit; limit = usageLimit(outcome)) {
      if (options.waitOnLimit === false) {
        ctx.err(`  ${item.agent} hit its usage limit (${limit.message}). Stopped; continue later with --first-run ${item.run}.`);
        removeWorkspace(workDir);
        rmSync(runDir, { recursive: true, force: true });
        ctx.out(`Appended ${results.length} result(s) to ${resultsFile}`);
        return results;
      }
      ctx.err(`  ${item.agent} hit its usage limit (${limit.message}). Waiting ${Math.round(limit.waitMs / 60_000)} min, then retrying this run.`);
      await (deps.sleep ?? sleep)(limit.waitMs);
      removeWorkspace(workDir);
      rmSync(runDir, { recursive: true, force: true });
      createWorkspace({ fixtureDir: paths.fixtureDir, destDir: workDir, nodeModulesDir: paths.nodeModulesDir, extraFiles });
      outcome = await deps.spawnAgent(command, options.timeoutMin * 60_000);
    }
    const usage = item.agent === "codex" ? parseCodexJsonl(outcome.stdout) : parseClaudeOutput(outcome.stdout);
    if (claudeHook) recall = readHookLog(hookLog);

    writeFileSync(join(rawDir, `${runName}.jsonl`), outcome.stdout);
    if (outcome.stderr.trim()) writeFileSync(join(rawDir, `${runName}.stderr.txt`), outcome.stderr);
    if (claudeHook && existsSync(hookLog)) copyFileSync(hookLog, join(rawDir, `${runName}.recall.jsonl`));

    restoreHarness(workDir, paths.fixtureDir);
    installHidden(workDir, item.task);
    const grade = await gradeWorkspace(workDir, item.task.checkIds);

    // The simulated reviewer. Every failed convention check gets its comment. With Meko the comments are kept for the next
    // agent; without it they are shown and then dropped, which is the point of the comparison.
    const comments: ReviewComment[] = reviewComments(item.task, grade.failedChecks);
    for (const comment of comments) {
      ctx.out(`  review [${comment.check}]: ${comment.comment}`);
      if (!meko) continue;
      try {
        await ctx.api().memoryAdd({
          text: reviewMemoryText(item.task, comment),
          datapackId: packId,
          agentId: "reviewer",
          metadata: { kind: "review", task: item.task.id, check: comment.check },
        });
      } catch (error) {
        ctx.err(`  could not save the review for ${comment.check}: ${redact(error instanceof Error ? error.message : String(error), ctx.env[KEY_ENV])}`);
      }
    }

    const result: RunResult = {
      ts: deps.now().toISOString(),
      experiment,
      agent: item.agent,
      condition: options.condition,
      task: item.task.id,
      run: item.run,
      model: modelFor(item.agent),
      datapackId: meko ? packId : null,
      pass: grade.pass,
      hiddenPass: grade.hiddenPass,
      suitePass: grade.suitePass,
      policyPass: grade.policyPass,
      inputTokens: usage.inputTokens,
      cachedTokens: usage.cachedTokens,
      outputTokens: usage.outputTokens,
      reasoningTokens: usage.reasoningTokens,
      ...totals(usage),
      costUsd: usage.costUsd,
      turns: usage.turns,
      shellCommands: usage.shellCommands,
      commands: usage.commands,
      mekoCalls: options.condition === "baseline" ? (usage.mekoCalls ?? 0) : usage.mekoCalls,
      mekoByTool: usage.mekoByTool,
      recallMemories: recall.memories,
      recallTokens: recall.tokens,
      recallMs: recall.ms,
      matchQuality: recall.matchQuality,
      recallTokensSaved: recall.tokensSaved,
      recallError: recall.error,
      failedChecks: grade.failedChecks,
      reviewComments: comments.length,
      wallMs: outcome.wallMs,
      agentExit: outcome.exitCode,
      timedOut: outcome.timedOut,
      error: errorSummary(item.agent, outcome, usage),
      failure: grade.pass ? null : redact(grade.failure, ctx.env[KEY_ENV]).slice(0, 1500),
    };
    appendFileSync(resultsFile, `${JSON.stringify(result)}\n`);
    results.push(result);
    const recalled = result.recallMemories === null ? "" : ` recall=${result.recallMemories}`;
    const failed = grade.failedChecks.length > 0 ? ` failed=${grade.failedChecks.join(",")}` : "";
    ctx.out(
      `  ${result.pass ? "PASS" : "FAIL"} tokens=${result.totalTokens ?? "?"} shell=${result.shellCommands ?? "?"} meko=${result.mekoCalls ?? "?"}${recalled} wall=${Math.round(result.wallMs / 1000)}s${failed}${result.error ? ` error=${result.error}` : ""}${result.recallError ? ` recall-error=${result.recallError}` : ""}`,
    );
    if (!options.keep) {
      removeWorkspace(workDir);
      rmSync(runDir, { recursive: true, force: true });
    }
  }

  if (!options.dryRun) ctx.out(`Appended ${results.length} result(s) to ${resultsFile}`);
  return results;
}
