import { useEffect, useId, useMemo, useState } from "react";
import type { ReactNode } from "react";
import * as ToggleGroup from "@radix-ui/react-toggle-group";
import {
  ArrowDown,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  GitBranch,
  Search,
  Terminal,
  X,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  author,
  authorName,
  compact,
  dollars,
  fmt,
  isRule,
  memoryLine,
  parseMemories,
  parseReport,
  pct,
  recallBlock,
  seconds,
  tasks,
} from "./model";
import type { CurvePoint, Memory, Pair, Report } from "./model";
import { REPOSITORY_URL } from "./config";

function useData<T>(filename: string, parse: (data: unknown) => T) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    fetch(`${import.meta.env.BASE_URL}data/${filename}`, {
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((json: unknown) => setData(parse(json)))
      .catch((reason: unknown) => {
        if (!controller.signal.aborted)
          setError(reason instanceof Error ? reason.message : "Request failed");
      });
    return () => controller.abort();
  }, [filename, parse, attempt]);
  return { data, error, retry: () => setAttempt((value) => value + 1) };
}

function Mark({ small = false }: { small?: boolean }) {
  return (
    <svg
      className={small ? "brand-mark small" : "brand-mark"}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
    >
      <g transform="rotate(32 20 20)" fill="currentColor">
        <rect x="9" y="5" width="8" height="24" rx="4" />
        <rect x="23" y="11" width="8" height="24" rx="4" />
      </g>
    </svg>
  );
}
function RichText({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(`[^`]+`)/g)
        .map((part, index) =>
          part.startsWith("`") && part.endsWith("`") ? (
            <code key={index}>{part.slice(1, -1)}</code>
          ) : (
            part
          ),
        )}
    </>
  );
}
function ErrorMessage({
  name,
  error,
  retry,
}: {
  name: string;
  error: string;
  retry: () => void;
}) {
  return (
    <div className="error-message" role="alert">
      <p>
        Could not load {name}. <span>{error}</span>
      </p>
      <button onClick={retry}>
        Try again <ArrowRight size={16} />
      </button>
    </div>
  );
}
function CopyButton({
  text,
  label = "Copy",
}: {
  text: string;
  label?: string;
}) {
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(""), 2500);
    return () => clearTimeout(timer);
  }, [status]);
  return (
    <button
      className="copy-button"
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setStatus("Copied");
        } catch {
          setStatus("Select and copy the text");
        }
      }}
    >
      {status === "Copied" ? <Check size={15} /> : <Copy size={15} />}
      <span aria-live="polite">{status || "Copy"}</span>
    </button>
  );
}

function Handoff({ memories }: { memories: Memory[] }) {
  const note = memories.find((memory) => !isRule(memory));
  return (
    <div
      className="handoff"
      aria-label="Knowledge flows from Claude Code through Meko to Codex"
    >
      <div className="handoff-top">
        <span>New session. Same team.</span>
        <GitBranch size={17} />
      </div>
      <div className="agent-node">
        <span className="agent-monogram">C</span>
        <div>
          <strong>Claude Code</strong>
          <span>Leaves a lesson</span>
        </div>
        <Check size={17} />
      </div>
      <div className="handoff-connector">
        <span />
        <span>remember</span>
      </div>
      <div className="memory-node">
        <Mark small />
        <div>
          <strong>One shared memory</strong>
          <span>Meko context engine · Yugabyte</span>
        </div>
        <span className="live-dot" />
      </div>
      <div className="handoff-connector">
        <span />
        <span>recall</span>
      </div>
      <div className="agent-node next-agent">
        <span className="agent-monogram">&gt;_</span>
        <div>
          <strong>Codex</strong>
          <span>Starts with the lesson</span>
        </div>
        <ArrowDownRight size={20} />
      </div>
      {note && (
        <p className="handoff-note">
          <span>From the ledger</span>
          <RichText text={note.text.split(/(?<=\.)\s/)[0]} />
        </p>
      )}
    </div>
  );
}

function Delta({
  label,
  value,
  unit,
  before,
  after,
  detail,
}: {
  label: string;
  value: number | null | undefined;
  unit: string;
  before: string;
  after: string;
  detail: string;
}) {
  const missing = value == null;
  const display = missing
    ? "N/A"
    : `${unit === "pp" && value > 0 ? "+" : ""}${fmt(unit === "pp" ? value : Math.abs(value))}${unit === "pp" ? "" : "%"}`;
  return (
    <div
      className="delta"
      aria-label={
        missing
          ? `${label}: unavailable`
          : `${label}: ${fmt(Math.abs(value))}${unit === "pp" ? " percentage points" : "%"} ${unit === "pp" ? (value >= 0 ? "higher" : "lower") : value >= 0 ? "lower" : "higher"}`
      }
    >
      <span className="delta-label">{label}</span>
      <div className="delta-value">
        {!missing &&
          unit !== "pp" &&
          value !== 0 &&
          (value > 0 ? (
            <ArrowDown size={29} strokeWidth={1.7} />
          ) : (
            <ArrowUpRight size={29} strokeWidth={1.7} />
          ))}
        <strong>{display}</strong>
        {!missing && unit === "pp" && <span>pts</span>}
      </div>
      <p>
        <span>{before}</span>
        <ArrowRight size={14} />
        <span>{after}</span>
      </p>
      <small>{detail}</small>
    </div>
  );
}

function Hero({ report, memories }: { report?: Report; memories: Memory[] }) {
  const baseline = report?.conditions.baseline,
    meko = report?.conditions.meko;
  const cost = report?.savings.costUsdPct;
  const costCopy =
    cost == null
      ? "Cost comparison unavailable."
      : Math.abs(cost) < 2
        ? `Cost barely moved: ${fmt(Math.abs(cost))}% ${cost >= 0 ? "lower" : "higher"}.`
        : `Reported cost was ${fmt(Math.abs(cost))}% ${cost >= 0 ? "lower" : "higher"}.`;
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="wrap">
        <div className="hero-content">
          <div className="hero-copy">
            <h1 id="hero-title">
              Different agents.
              <br />
              <span>Shared knowledge.</span>
            </h1>
            <p>
              One memory for Claude Code and Codex.
              <br className="desktop-break" /> So the next agent starts where
              the last one left off.
            </p>
            <div className="hero-actions">
              <a className="button accent" href="#results">
                See the evidence <ArrowDown size={17} />
              </a>
              <a className="text-link" href="#how-it-works">
                How Baton works <ArrowUpRight size={17} />
              </a>
            </div>
            <div className="powered">
              <span className="powered-dot" /> Built on Meko, the context engine
              by Yugabyte
            </div>
          </div>
          <Handoff memories={memories} />
        </div>
        <div className="result-intro">
          <span>
            Pilot results{" "}
            <span className="muted-on-dark">/ with Meko vs. without</span>
          </span>
          <a
            href={`${import.meta.env.BASE_URL}data/report.json`}
            target="_blank"
            rel="noreferrer"
          >
            View source JSON <ArrowUpRight size={13} />
          </a>
        </div>
        <div className="deltas" aria-busy={!report}>
          <Delta
            label="Pass rate"
            value={report?.savings.passRatePoints}
            unit="pp"
            before={pct(baseline?.passRate)}
            after={pct(meko?.passRate)}
            detail="percentage point change"
          />
          <Delta
            label="Shell commands"
            value={report?.savings.shellCommandsPct}
            unit="%"
            before={fmt(baseline?.shellCommands.median)}
            after={fmt(meko?.shellCommands.median)}
            detail="median commands per run"
          />
          <Delta
            label="Wall time"
            value={report?.savings.wallMsPct}
            unit="%"
            before={seconds(baseline?.wallMs.median)}
            after={seconds(meko?.wallMs.median)}
            detail="median time per run"
          />
          <Delta
            label="Total tokens"
            value={report?.savings.totalTokensPct}
            unit="%"
            before={compact(baseline?.totalTokens.median)}
            after={compact(meko?.totalTokens.median)}
            detail="median tokens, including cached"
          />
        </div>
        <div className="pilot-note">
          <span className="pilot-tag">Pilot, not proof</span>
          <p>
            {report
              ? `${fmt(report.totalRuns)} recorded runs: ${fmt(baseline?.runs)} baseline, ${fmt(meko?.runs)} with Meko. `
              : "Loading recorded runs. "}
            {costCopy} Small, unequal samples; the full campaign is still to
            come.
          </p>
        </div>
      </div>
    </section>
  );
}

function RecallPreview({ memories }: { memories: Memory[] }) {
  const [expanded, setExpanded] = useState(false);
  const unique = useMemo(
    () => [
      ...new Map(memories.map((memory) => [memory.text, memory])).values(),
    ],
    [memories],
  );
  const rules = unique.filter(isRule),
    notes = unique.filter((memory) => !isRule(memory));
  const entries = expanded
    ? [...rules, ...notes]
    : [...rules.slice(0, 2), ...notes.slice(0, 1)];
  const text = recallBlock(entries);
  return (
    <div className="recall-panel">
      <div className="recall-toolbar">
        <span>
          <Terminal size={16} /> What the next agent reads
        </span>
        <CopyButton text={text} label="Copy the recall example" />
      </div>
      <div
        className="recall-code"
        tabIndex={0}
        role="region"
        aria-label="Example recall block"
      >
        <pre>
          {!entries.length ? (
            text
          ) : (
            <>
              <span className="code-opening">
                Baton recall: team knowledge for this repo that is not written
                down in the code (most relevant first).
              </span>
              {entries.some(isRule) && (
                <>
                  <span className="code-heading">
                    {"\n\n"}Team rules from earlier code reviews. They are
                    binding: apply every rule that touches the code you write,
                    even when the task does not repeat it.
                  </span>
                  {entries.filter(isRule).map((memory, index) => (
                    <span className="recall-line" key={memory.id}>
                      <b>R{index + 1}.</b> {memoryLine(memory)}
                    </span>
                  ))}
                </>
              )}
              {entries.some((memory) => !isRule(memory)) && (
                <>
                  <span className="code-heading">
                    {"\n\n"}Notes from earlier agents (check them against the
                    code before relying on them):
                  </span>
                  {entries
                    .filter((memory) => !isRule(memory))
                    .map((memory, index) => (
                      <span className="recall-line" key={memory.id}>
                        <b>{index + 1}.</b> {memoryLine(memory)}
                      </span>
                    ))}
                </>
              )}
            </>
          )}
        </pre>
      </div>
      <div className="recall-footer">
        <span>
          Real ledger entries. Reconstructed CLI format.
          <br />
          Preview only; not a live Meko search.
        </span>
        {unique.length > entries.length || expanded ? (
          <button
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
          >
            {expanded ? "Show less" : `All ${unique.length} unique entries`}
            <ChevronDown size={15} className={expanded ? "rotated" : ""} />
          </button>
        ) : null}
      </div>
    </div>
  );
}

function HowItWorks({ memories }: { memories: Memory[] }) {
  return (
    <section
      className="how-section section wrap"
      id="how-it-works"
      aria-labelledby="how-title"
    >
      <div className="how-copy">
        <h2 id="how-title">
          The work resets.
          <br />
          The knowledge stays.
        </h2>
        <p className="section-intro">
          A fresh session should not mean a fresh start. Baton makes the handoff
          automatic.
        </p>
        <ol className="workflow">
          <li>
            <span>1</span>
            <div>
              <h3>Recall before the task</h3>
              <p>
                A Claude Code hook or <code>baton exec</code> puts relevant team
                knowledge in the prompt.
              </p>
            </div>
          </li>
          <li>
            <span>2</span>
            <div>
              <h3>Leave a note after</h3>
              <p>
                The agent saves what it learned to Meko. Gotchas, decisions, and
                the reason behind them.
              </p>
            </div>
          </li>
          <li>
            <span>3</span>
            <div>
              <h3>Make the review stick</h3>
              <p>
                Reviewer comments become binding team rules. The next agent
                reads them before writing code.
              </p>
            </div>
          </li>
        </ol>
        <a className="inline-link" href="#memory">
          Meet the shared memory <ArrowRight size={17} />
        </a>
      </div>
      <RecallPreview memories={memories} />
    </section>
  );
}

type ChartRow = {
  n: number;
  baseline: number | null;
  meko: number | null;
  baselinePoint?: CurvePoint;
  mekoPoint?: CurvePoint;
};
function LearningChart({ report }: { report: Report }) {
  const [metric, setMetric] = useState("total");
  const chartId = useId();
  const data = useMemo(() => {
    const rows = new Map<number, ChartRow>();
    for (const condition of ["baseline", "meko"] as const) {
      for (const point of report.learningCurve[condition]) {
        const row = rows.get(point.n) ?? {
          n: point.n,
          baseline: null,
          meko: null,
        };
        row[condition] =
          metric === "total"
            ? point.medianTotalTokens
            : point.medianUncachedTokens;
        row[`${condition}Point`] = point;
        rows.set(point.n, row);
      }
    }
    return [...rows.values()].sort((a, b) => a.n - b.n);
  }, [report, metric]);
  return (
    <div className="chart-panel">
      <div className="chart-heading">
        <div>
          <h3 id={chartId}>Does the next run get easier?</h3>
          <p>
            Median {metric === "total" ? "total" : "uncached"} tokens by run
            index
          </p>
        </div>
        <ToggleGroup.Root
          className="segmented"
          type="single"
          value={metric}
          onValueChange={(value) => value && setMetric(value)}
          aria-label="Token metric"
        >
          <ToggleGroup.Item value="total">Total tokens</ToggleGroup.Item>
          <ToggleGroup.Item value="uncached">Uncached</ToggleGroup.Item>
        </ToggleGroup.Root>
      </div>
      <div className="chart-legend">
        <span>
          <i className="legend-line baseline" />
          Without memory
        </span>
        <span>
          <i className="legend-line" />
          With Meko
        </span>
      </div>
      {data.length ? (
        <>
          <div
            className="chart"
            role="img"
            aria-labelledby={chartId}
            aria-describedby={`${chartId}-description`}
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={data}
                margin={{ top: 20, right: 24, bottom: 8, left: 8 }}
                accessibilityLayer
              >
                <CartesianGrid
                  vertical={false}
                  stroke="#dce3dc"
                  strokeDasharray="3 5"
                />
                <XAxis
                  dataKey="n"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "#52635b", fontSize: 12 }}
                  tickMargin={12}
                  tickFormatter={(value: number) => `Run ${value}`}
                  padding={{ left: 18, right: 18 }}
                />
                <YAxis
                  tickFormatter={(value: number) => compact(value)}
                  tickLine={false}
                  axisLine={false}
                  width={52}
                  tick={{ fill: "#52635b", fontSize: 12 }}
                  domain={[0, "auto"]}
                />
                <Tooltip
                  cursor={{ stroke: "#9aa99e", strokeDasharray: "3 3" }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload as ChartRow;
                    return (
                      <div className="chart-tooltip">
                        <strong>Run {label}</strong>
                        {(["baseline", "meko"] as const).map((condition) => (
                          <p key={condition}>
                            <span>
                              {condition === "meko"
                                ? "With Meko"
                                : "Without memory"}
                            </span>
                            <b>{fmt(row[condition], 0)} tokens</b>
                            <small>
                              {pct(row[`${condition}Point`]?.passRate)} passed ·{" "}
                              {fmt(row[`${condition}Point`]?.runs)} runs
                            </small>
                          </p>
                        ))}
                      </div>
                    );
                  }}
                />
                <Line
                  type="linear"
                  dataKey="baseline"
                  name="Without memory"
                  stroke="#78877f"
                  strokeWidth={2}
                  strokeDasharray="6 5"
                  dot={{ r: 5, fill: "#f6f8f3", strokeWidth: 2 }}
                  activeDot={{ r: 7 }}
                  isAnimationActive={false}
                  connectNulls={false}
                />
                <Line
                  type="linear"
                  dataKey="meko"
                  name="With Meko"
                  stroke="#25694f"
                  strokeWidth={3}
                  dot={{
                    r: 5,
                    fill: "#25694f",
                    strokeWidth: 2,
                    stroke: "#fff",
                  }}
                  activeDot={{ r: 7 }}
                  isAnimationActive={false}
                  connectNulls={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div
            className="outcomes"
            tabIndex={0}
            role="region"
            aria-label="Pass outcomes by condition and run index"
            style={{ "--run-count": data.length } as React.CSSProperties}
          >
            <div className="outcome-label">
              <strong>Pass outcome</strong>
              <span>by run index</span>
            </div>
            {(["baseline", "meko"] as const).map((condition) => (
              <div className="outcome-row" key={condition}>
                <span>
                  {condition === "meko" ? "With Meko" : "Without memory"}
                </span>
                <div className="outcome-cells">
                  {data.map((row) => {
                    const point = row[`${condition}Point`],
                      rate = point?.passRate;
                    return (
                      <div
                        className={`outcome-cell ${rate == null ? "missing" : rate >= 1 ? "pass" : rate <= 0 ? "fail" : "mixed"}`}
                        key={row.n}
                        title={`Run ${row.n}: ${rate == null ? "no data" : `${pct(rate)} passed across ${fmt(point?.runs)} runs`}`}
                      >
                        <span>{rate == null ? "N/A" : pct(rate)}</span>
                        <small>Run {row.n}</small>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <p className="chart-description" id={`${chartId}-description`}>
            Each index pools the same numbered run across task series. Pass
            outcomes show rates, not individual verdicts. Missing points mean no
            recorded data.
          </p>
          <details className="chart-data">
            <summary>View chart data as a table</summary>
            <div
              className="table-scroll"
              tabIndex={0}
              role="region"
              aria-label="Learning curve data"
            >
              <table>
                <thead>
                  <tr>
                    <th>Run</th>
                    <th>Condition</th>
                    <th>Tokens</th>
                    <th>Pass rate</th>
                    <th>Runs</th>
                  </tr>
                </thead>
                <tbody>
                  {data.flatMap((row) =>
                    (["baseline", "meko"] as const).map((condition) => (
                      <tr key={`${row.n}-${condition}`}>
                        <td>{row.n}</td>
                        <td>
                          {condition === "meko"
                            ? "With Meko"
                            : "Without memory"}
                        </td>
                        <td>{fmt(row[condition], 0)}</td>
                        <td>{pct(row[`${condition}Point`]?.passRate)}</td>
                        <td>{fmt(row[`${condition}Point`]?.runs)}</td>
                      </tr>
                    )),
                  )}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : (
        <p className="empty-state">
          No learning curve is recorded in this report yet.
        </p>
      )}
    </div>
  );
}

function TaskTable({ report }: { report: Report }) {
  const taskIds = [
    ...new Set([...Object.keys(tasks), ...Object.keys(report.byTask)]),
  ].sort();
  return (
    <div className="task-section">
      <div className="table-heading">
        <h3>Same tickets. Different starting points.</h3>
        <span>
          Without memory <ArrowRight size={13} /> With Meko
        </span>
      </div>
      <p className="scroll-hint">Scroll to compare every metric <ArrowRight size={13} /></p>
      <div
        className="table-scroll"
        role="region"
        aria-label="Results by task"
        tabIndex={0}
      >
        <table className="task-table">
          <thead>
            <tr>
              <th>Task / unspoken team rule</th>
              <th>Runs</th>
              <th>Pass rate</th>
              <th>Shell commands</th>
              <th>Wall time</th>
              <th>Total tokens</th>
            </tr>
          </thead>
          <tbody>
            {taskIds.map((id) => {
              const pair = report.byTask[id];
              return (
                <tr key={id}>
                  <th scope="row">
                    <span className="task-name">
                      <span className="task-id">{id}</span>
                      {tasks[id]?.title ?? id}
                    </span>
                    <small>
                      {tasks[id]?.rule ??
                        "Task details are not available in this snapshot."}
                    </small>
                  </th>
                  {pair ? (
                    <>
                      <td>
                        <Comparison pair={pair} get={(s) => fmt(s.runs)} />
                      </td>
                      <td>
                        <Comparison pair={pair} get={(s) => pct(s.passRate)} />
                      </td>
                      <td>
                        <Comparison
                          pair={pair}
                          get={(s) => fmt(s.shellCommands.median)}
                        />
                      </td>
                      <td>
                        <Comparison
                          pair={pair}
                          get={(s) => seconds(s.wallMs.median)}
                        />
                      </td>
                      <td>
                        <Comparison
                          pair={pair}
                          get={(s) => compact(s.totalTokens.median)}
                        />
                      </td>
                    </>
                  ) : (
                    <td colSpan={5} className="not-run">
                      Not measured in this snapshot
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="agent-summary">
        <span>Agents in this report</span>
        {Object.entries(report.byAgent).length ? (
          Object.entries(report.byAgent).map(([agent, pair]) => (
            <p key={agent}>
              <span className={`author-badge ${author(agent)}`}>
                {authorName(agent)}
              </span>
              <span>
                {fmt(pair.baseline.runs)} baseline / {fmt(pair.meko.runs)} Meko
                runs
              </span>
              <span>
                Pass {pct(pair.baseline.passRate)} <ArrowRight size={12} />{" "}
                <b>{pct(pair.meko.passRate)}</b>
              </span>
            </p>
          ))
        ) : (
          <p>Agent breakdown unavailable.</p>
        )}
      </div>
    </div>
  );
}
function Comparison({
  pair,
  get,
}: {
  pair: Pair;
  get: (summary: Pair["baseline"]) => string;
}) {
  return (
    <span className="comparison">
      <span>{get(pair.baseline)}</span>
      <ArrowRight size={12} />
      <strong>{get(pair.meko)}</strong>
    </span>
  );
}

function Results({ report }: { report?: Report }) {
  return (
    <section
      className="results-section section"
      id="results"
      aria-labelledby="results-title"
    >
      <div className="wrap">
        <div className="section-heading">
          <div>
            <h2 id="results-title">
              Less rediscovery.
              <br />
              More evidence.
            </h2>
            <p className="section-intro">
              Same repo, same tickets. One condition starts fresh.
              <br className="desktop-break" /> The other carries knowledge
              forward.
            </p>
          </div>
          <div className="method-note">
            <span className="status-dot" />
            <p>
              <strong>A small pilot, in the open</strong>The planned campaign
              runs each ticket ten times per condition. These are the recorded
              runs so far. Reviewer comments come from fixed acceptance checks,
              not a human reviewer.
            </p>
          </div>
        </div>
        {report ? (
          <>
            <LearningChart report={report} />
            <TaskTable report={report} />
            <div className="recall-stats">
              <p>
                <strong>{pct(report.conditions.meko.recallHitRate)}</strong>
                <span>of Meko runs recalled a memory</span>
              </p>
              <p>
                <strong>
                  {fmt(report.conditions.meko.recallMemories.median)}
                </strong>
                <span>memories per recall, median</span>
              </p>
              <p>
                <strong>
                  {fmt(report.conditions.meko.recallTokens.median)}
                </strong>
                <span>tokens in the recall, median</span>
              </p>
              <p>
                <strong>
                  {dollars(report.conditions.baseline.costUsd.median)}{" "}
                  <ArrowRight size={14} />{" "}
                  {dollars(report.conditions.meko.costUsd.median)}
                </strong>
                <span>reported cost per run, median</span>
              </p>
            </div>
            <p className="data-note">
              Headline savings compare medians; pass rate uses percentage
              points. Cost is reported by Claude only. Cached tokens are
              included in total tokens. No missing values are treated as zero.
            </p>
          </>
        ) : (
          <p className="empty-state">
            The benchmark appears here when the report is available.
          </p>
        )}
      </div>
    </section>
  );
}

function MemoryLedger({
  memories,
  loading,
}: {
  memories: Memory[];
  loading: boolean;
}) {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(5);
  const filtered = memories.filter(
    (memory) =>
      (filter === "all" || author(memory.agent) === filter) &&
      `${memory.text} ${memory.files.join(" ")}`
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
  );
  const count = (value: string) =>
    value === "all"
      ? memories.length
      : memories.filter((memory) => author(memory.agent) === value).length;
  const labels: Record<string, string> = {
    all: "Everyone",
    claude: "Claude Code",
    codex: "Codex",
    reviewer: "Reviewer",
  };
  return (
    <section
      className="memory-section section wrap"
      id="memory"
      aria-labelledby="memory-title"
    >
      <div className="section-heading">
        <div>
          <h2 id="memory-title">Good work leaves a trace.</h2>
          <p className="section-intro">
            The memory ledger. Real lessons, with an author attached.
          </p>
        </div>
        <a
          className="inline-link"
          href={`${import.meta.env.BASE_URL}data/memories.json`}
          target="_blank"
          rel="noreferrer"
        >
          Explore the raw memories <ArrowUpRight size={16} />
        </a>
      </div>
      <div className="ledger-controls">
        <ToggleGroup.Root
          className="author-filters"
          type="single"
          value={filter}
          onValueChange={(value) => {
            if (value) {
              setFilter(value);
              setLimit(5);
            }
          }}
          aria-label="Filter memories by author"
        >
          {Object.entries(labels).map(([value, label]) => (
            <ToggleGroup.Item key={value} value={value}>
              {label}
              <span>{count(value)}</span>
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
        <label className="search-field">
          <Search size={17} />
          <span className="sr-only">Search memories</span>
          <input
            type="search"
            placeholder="Search the knowledge"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setLimit(5);
            }}
          />
        </label>
      </div>
      <div className="ledger-count" role="status">
        {loading
          ? "Loading memories…"
          : `${filtered.length} ${filtered.length === 1 ? "memory" : "memories"}${query ? ` matching “${query}”` : ""} · newest first`}
      </div>
      <div className="ledger-list">
        {filtered.slice(0, limit).map((memory) => (
          <article className="memory-row" key={memory.id}>
            <div className="memory-author">
              <span className={`author-badge ${author(memory.agent)}`}>
                {authorName(memory.agent)}
              </span>
              <span>
                {isRule(memory)
                  ? "Binding review rule"
                  : /^\[gotcha\]/i.test(memory.text)
                    ? "Gotcha"
                    : "Agent note"}
              </span>
            </div>
            <div className="memory-body">
              <p>
                <RichText
                  text={memory.text.replace(
                    /^\[(?:review|gotcha|decision|convention)\]\s*/i,
                    "",
                  )}
                />
              </p>
              {memory.files.length > 0 && (
                <div className="memory-files">
                  {memory.files.map((file) => (
                    <code key={file}>{file}</code>
                  ))}
                </div>
              )}
              <span
                className="memory-id"
                title={
                  memory.conversationId
                    ? `Conversation ${memory.conversationId}`
                    : undefined
                }
              >
                #{memory.id.slice(0, 8)}
              </span>
            </div>
            <MemoryTime value={memory.createdAt} />
          </article>
        ))}
      </div>
      {!loading && !filtered.length && (
        <div className="empty-state">
          <Search size={23} />
          <h3>
            {query
              ? "No matching memories"
              : `No ${filter === "all" ? "" : `${labels[filter]} `}memories yet`}
          </h3>
          <p>
            {query
              ? "Try another phrase or clear the filters."
              : "This snapshot has no notes from this author. The next handoff can change that."}
          </p>
          <button
            className="inline-link"
            onClick={() => {
              setQuery("");
              setFilter("all");
            }}
          >
            Show every memory <ArrowRight size={16} />
          </button>
        </div>
      )}
      {filtered.length > 5 && (
        <button
          className="show-more"
          onClick={() =>
            setLimit(limit >= filtered.length ? 5 : filtered.length)
          }
          aria-expanded={limit >= filtered.length}
        >
          {limit >= filtered.length
            ? "Show fewer memories"
            : `Show all ${filtered.length} memories`}
          <ChevronDown
            size={16}
            className={limit >= filtered.length ? "rotated" : ""}
          />
        </button>
      )}
    </section>
  );
}
function MemoryTime({ value }: { value: string }) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime()))
    return <span className="memory-time">Time unavailable</span>;
  return (
    <time className="memory-time" dateTime={value}>
      <span>
        {date.toLocaleDateString("en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
          timeZone: "UTC",
        })}
      </span>
      <span>
        {date.toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "UTC",
        })}{" "}
        UTC
      </span>
    </time>
  );
}

const setupCommand =
  "npm install\nnpm run build\nnpm link --workspace packages/cli";
const initCommand =
  'export MEKO_API_KEY="<your key>"\nbaton init --install-hook';
const execCommand = 'baton exec -- codex exec "Add a language field to Book"';
function Command({
  title,
  children,
  command,
}: {
  title: string;
  children?: ReactNode;
  command: string;
}) {
  return (
    <div className="command-block">
      <div>
        <h3>{title}</h3>
        <CopyButton text={command} label={`Copy: ${title}`} />
      </div>
      {children}
      <pre tabIndex={0}>{command}</pre>
    </div>
  );
}
function TryIt({ onRepository }: { onRepository: () => void }) {
  return (
    <section className="try-section" id="try-it" aria-labelledby="try-title">
      <div className="wrap try-layout">
        <div>
          <h2 id="try-title">
            Give the next agent
            <br />a head start.
          </h2>
          <p>Set up once. Keep what your team learns.</p>
          <a
            className="button accent"
            href={REPOSITORY_URL ?? "#try-it"}
            aria-label={
              REPOSITORY_URL
                ? "Get the code on GitHub"
                : "GitHub repository (link coming soon)"
            }
            onClick={(event) => {
              if (!REPOSITORY_URL) {
                event.preventDefault();
                onRepository();
              }
            }}
          >
            Get the code <ArrowUpRight size={18} />
          </a>
          <div className="requirements">
            Node.js 22+ · Meko API key
            <br />
            Claude Code or Codex CLI
          </div>
        </div>
        <div className="commands">
          <Command
            title="Install from the cloned repository"
            command={setupCommand}
          />
          <Command
            title="Connect your repo to shared memory"
            command={initCommand}
          >
            <p>Run in your project. Keep the API key in your environment.</p>
          </Command>
          <Command
            title="Run Codex with the handoff included"
            command={execCommand}
          />
          <p className="claude-note">
            Using Claude Code? The installed hook recalls memory before each
            prompt. Both agents are instructed to leave a note after the task.
          </p>
        </div>
      </div>
    </section>
  );
}

export default function App() {
  const report = useData("report.json", parseReport);
  const memories = useData("memories.json", parseMemories);
  const [repoNotice, setRepoNotice] = useState(false);
  useEffect(() => {
    if (!repoNotice) return;
    const timer = setTimeout(() => setRepoNotice(false), 7000);
    return () => clearTimeout(timer);
  }, [repoNotice]);
  const repository = () => setRepoNotice(true);
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="opening">
        <header className="site-header wrap">
          <a className="brand" href="#" aria-label="Baton home">
            <Mark />
            <span>
              baton<span className="brand-period">.</span>
            </span>
          </a>
          <nav aria-label="Main navigation">
            <a href="#how-it-works">How it works</a>
            <a href="#results">Benchmark</a>
            <a href="#memory">Memory</a>
          </nav>
          <a href="#try-it" className="header-cta">
            Try Baton <ArrowUpRight size={16} />
          </a>
        </header>
      </div>
      <main id="main">
        <Hero report={report.data} memories={memories.data ?? []} />
        <div className="resource-errors wrap">
          {report.error && (
            <ErrorMessage
              name="the benchmark report"
              error={report.error}
              retry={report.retry}
            />
          )}
          {memories.error && (
            <ErrorMessage
              name="the memory ledger"
              error={memories.error}
              retry={memories.retry}
            />
          )}
        </div>
        <HowItWorks memories={memories.data ?? []} />
        <Results report={report.data} />
        <MemoryLedger
          memories={memories.data ?? []}
          loading={!memories.data && !memories.error}
        />
        <TryIt onRepository={repository} />
      </main>
      <footer className="footer wrap">
        <a className="brand" href="#" aria-label="Baton home">
          <Mark small />
          <span>baton.</span>
        </a>
        <span>One memory. Every agent.</span>
        <div>
          <span>Built on Meko by Yugabyte</span>
          <a
            className="footer-repo"
            href={REPOSITORY_URL ?? "#try-it"}
            aria-label={
              REPOSITORY_URL
                ? "GitHub repository"
                : "GitHub repository (link coming soon)"
            }
            onClick={(event) => {
              if (!REPOSITORY_URL) {
                event.preventDefault();
                repository();
              }
            }}
          >
            GitHub <ArrowUpRight size={14} />
          </a>
        </div>
      </footer>
      {repoNotice && (
        <div className="repository-notice" role="status">
          <GitBranch size={20} />
          <p>
            <strong>Repository link coming soon</strong>This is the GitHub
            placeholder. The CLI setup commands are ready below.
          </p>
          <button
            onClick={() => setRepoNotice(false)}
            aria-label="Dismiss repository notice"
          >
            <X size={18} />
          </button>
        </div>
      )}
    </>
  );
}
