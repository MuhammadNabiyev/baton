export type AgentName = "codex" | "claude";
export type Condition = "baseline" | "meko";

export interface ParsedUsage {
  /** All input tokens the agent processed, cached ones included. */
  inputTokens: number | null;
  /** The cached part of inputTokens. */
  cachedTokens: number | null;
  outputTokens: number | null;
  reasoningTokens: number | null;
  costUsd: number | null;
  turns: number | null;
  /** Shell commands the agent ran. null when the output format does not list tool calls. */
  shellCommands: number | null;
  /** The shell commands themselves, shortened. Same length as shellCommands when both are known. */
  commands: string[];
  mekoCalls: number | null;
  mekoByTool: Record<string, number>;
  finalMessage: string | undefined;
  errors: string[];
}

export interface RunResult {
  ts: string;
  experiment: string;
  agent: AgentName;
  condition: Condition;
  task: string;
  run: number;
  model: string | null;
  datapackId: string | null;
  pass: boolean;
  hiddenPass: boolean;
  suitePass: boolean;
  policyPass: boolean;
  inputTokens: number | null;
  cachedTokens: number | null;
  outputTokens: number | null;
  reasoningTokens: number | null;
  totalTokens: number | null;
  uncachedTokens: number | null;
  costUsd: number | null;
  turns: number | null;
  shellCommands: number | null;
  commands: string[];
  mekoCalls: number | null;
  mekoByTool: Record<string, number>;
  /** Memories Meko returned for the recall that ran before the task (hook for Claude, prepended brief for Codex). */
  recallMemories: number | null;
  /** Rough size of that brief: characters divided by four. */
  recallTokens: number | null;
  recallMs: number | null;
  matchQuality: string | null;
  /** Meko's own estimate (token_savings.tokens_saved) for the recall. */
  recallTokensSaved: number | null;
  recallError: string | null;
  /** Hidden check ids that failed, and how many reviewer comments they produced. */
  failedChecks: string[];
  reviewComments: number;
  wallMs: number;
  agentExit: number | null;
  timedOut: boolean;
  error: string | null;
  failure: string | null;
}
