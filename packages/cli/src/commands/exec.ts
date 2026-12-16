import { basename, extname } from "node:path";
import { resolveAgent, resolveDatapack, type Ctx } from "../context.js";
import { CliError, redact } from "../errors.js";
import { KEY_ENV } from "../meko/client.js";
import type { RunChildFn } from "../childProcess.js";
import { buildPrompt, recallBrief } from "../recall.js";

export interface ExecOptions {
  task?: string;
  datapack?: string;
  agent?: string;
  /** Print the recall block to stderr before the agent starts, so the person can see what the agent was given. */
  show?: boolean;
}

export interface ExecDeps {
  readStdin: () => Promise<string>;
  runChild: RunChildFn;
}

/**
 * For agents without a prompt hook (Codex): search shared memory with the task text, put the notes in front of the task,
 * then run the agent command with the longer prompt. The prompt is the last argument, or stdin when the last argument
 * is "-". If recall fails the agent still runs, with the original prompt.
 */
export async function runExec(ctx: Ctx, argv: string[], options: ExecOptions, deps: ExecDeps): Promise<number> {
  const [command, ...args] = argv;
  if (!command) throw new CliError("Give the agent command after --, for example: baton exec -- codex exec --json -");
  const last = args.at(-1);
  if (last === undefined || (last.startsWith("-") && last !== "-")) {
    throw new CliError("Put the prompt last, or end the command with - to read it from stdin.");
  }
  const fromStdin = last === "-";
  const task = fromStdin ? (await deps.readStdin()).trim() : last;
  if (!task) throw new CliError("The prompt is empty.");

  const guess = basename(command, extname(command)).toLowerCase();
  const agent = options.agent ?? (/^[a-z0-9_.-]{1,32}$/.test(guess) ? guess : resolveAgent(ctx, undefined));
  let prompt = task;
  try {
    const datapackId = resolveDatapack(ctx, options.datapack, true);
    const outcome = await recallBrief(ctx.api(), { query: options.task ?? task, datapackId, agentId: agent });
    prompt = buildPrompt(task, outcome);
    ctx.err(`baton: recalled ${outcome.memories} ${outcome.memories === 1 ? "memory" : "memories"} (about ${outcome.tokens} tokens)`);
    if (options.show) ctx.err(outcome.injection);
  } catch (error) {
    ctx.err(`baton: recall skipped (${redact(error instanceof Error ? error.message : String(error), ctx.env[KEY_ENV])}); running the agent as is`);
  }

  return deps.runChild({
    command,
    args: fromStdin ? args : [...args.slice(0, -1), prompt],
    stdin: fromStdin ? prompt : undefined,
    env: ctx.env,
    cwd: ctx.cwd,
  });
}
