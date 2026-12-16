import { appendFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderBlock } from "../agentsBlock.js";
import type { Ctx } from "../context.js";
import { CliError, redact } from "../errors.js";
import { KEY_ENV, requireApiKey } from "../meko/client.js";
import { buildCommand, DEFAULT_CODEX_MODEL, displayCommand, type AgentCommand, type ClaudeFormat } from "./agents.js";
import type { RepoPaths } from "./paths.js";
import { loadTask, resolveTaskIds, type Task } from "./tasks.js";
import { spawnAgent, type SpawnAgentFn } from "./spawn.js";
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
  datapack?: string;
  experiment?: string;
  claudeFormat: ClaudeFormat;
  agentArgs: string[];
  tmpRoot?: string;
}

export interface BenchDeps {
  spawnAgent: SpawnAgentFn;
  now: () => Date;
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
export function planRuns(tasks: Task[], runs: number, agent: AgentName | "alternate"): PlannedRun[] {
  const plan: PlannedRun[] = [];
  for (let run = 1; run <= runs; run += 1) {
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

export async function runBench(ctx: Ctx, paths: RepoPaths, options: BenchRunOptions, deps: BenchDeps = defaultBenchDeps): Promise<RunResult[]> {
  if (!Number.isInteger(options.runs) || options.runs < 1) throw new CliError("--runs must be a positive integer.");
  const tasks = resolveTaskIds(paths, options.task).map((id) => loadTask(paths, id));
  const plan = planRuns(tasks, options.runs, options.agent);
  const experiment = options.experiment ?? experimentName(deps.now());
  const tmpRoot = options.tmpRoot ?? join(tmpdir(), "baton-bench");
  const modelFor = (agent: AgentName): string | null => options.model ?? (agent === "codex" ? DEFAULT_CODEX_MODEL : null);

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

  const results: RunResult[] = [];
  const resultsFile = join(paths.resultsDir, `${dayStamp(deps.now())}.jsonl`);
  if (!options.dryRun) mkdirSync(paths.resultsDir, { recursive: true });

  for (const item of plan) {
    const label = `[${item.seq}/${plan.length}] agent=${item.agent} condition=${options.condition} task=${item.task.id} run=${item.run}`;
    const runDir = join(tmpRoot, `${experiment}-${options.condition}-${item.task.id}-r${item.run}-${item.agent}`);
    const workDir = join(runDir, "ws");
    const command: AgentCommand = buildCommand({
      agent: item.agent,
      condition: options.condition,
      prompt: item.task.prompt,
      workDir,
      runDir,
      env: ctx.env,
      model: options.model,
      claudeFormat: options.claudeFormat,
      extraArgs: options.agentArgs,
    });

    if (options.dryRun) {
      ctx.out(label);
      ctx.out(`  workspace: ${workDir}`);
      ctx.out(`  $ ${displayCommand(command)}`);
      if (command.stdin !== undefined) ctx.out(`  stdin: ${JSON.stringify(command.stdin)}`);
      if (options.condition === "meko") ctx.out(`  workspace gets AGENTS.md and CLAUDE.md with the Baton block for datapack ${datapackId}`);
      ctx.out(`  then: hidden tests + suite + policy, append to ${join(paths.resultsDir, `${dayStamp(deps.now())}.jsonl`)}`);
      continue;
    }

    ctx.out(label);
    const block = options.condition === "meko" && datapackId ? `${renderBlock(datapackId)}\n` : undefined;
    createWorkspace({
      fixtureDir: paths.fixtureDir,
      destDir: workDir,
      nodeModulesDir: paths.nodeModulesDir,
      extraFiles: block ? { "AGENTS.md": block, "CLAUDE.md": block } : undefined,
    });

    const timeoutMs = options.timeoutMin * 60_000;
    const outcome = await deps.spawnAgent(command, timeoutMs);
    const usage = item.agent === "codex" ? parseCodexJsonl(outcome.stdout) : parseClaudeOutput(outcome.stdout);

    restoreHarness(workDir, paths.fixtureDir);
    installHidden(workDir, item.task);
    const grade = gradeWorkspace(workDir);

    const result: RunResult = {
      ts: deps.now().toISOString(),
      experiment,
      agent: item.agent,
      condition: options.condition,
      task: item.task.id,
      run: item.run,
      model: modelFor(item.agent),
      datapackId: options.condition === "meko" ? (datapackId ?? null) : null,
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
      mekoCalls: options.condition === "baseline" ? (usage.mekoCalls ?? 0) : usage.mekoCalls,
      mekoByTool: usage.mekoByTool,
      wallMs: outcome.wallMs,
      agentExit: outcome.exitCode,
      timedOut: outcome.timedOut,
      error: errorSummary(item.agent, outcome, usage),
      failure: grade.pass ? null : redact(grade.failure, ctx.env[KEY_ENV]).slice(0, 1500),
    };
    appendFileSync(resultsFile, `${JSON.stringify(result)}\n`);
    results.push(result);
    ctx.out(
      `  ${result.pass ? "PASS" : "FAIL"} tokens=${result.totalTokens ?? "?"} shell=${result.shellCommands ?? "?"} meko=${result.mekoCalls ?? "?"} wall=${Math.round(result.wallMs / 1000)}s${result.error ? ` error=${result.error}` : ""}`,
    );
    if (!options.keep) {
      removeWorkspace(workDir);
      rmSync(runDir, { recursive: true, force: true });
    }
  }

  if (!options.dryRun) ctx.out(`Appended ${results.length} result(s) to ${resultsFile}`);
  return results;
}
