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
  mekoCalls: number | null;
  mekoByTool: Record<string, number>;
  wallMs: number;
  agentExit: number | null;
  timedOut: boolean;
  error: string | null;
  failure: string | null;
}
