import { useEffect, useMemo, useState } from "react";
import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { ArrowDown, ArrowUpRight, Github, Search } from "lucide-react";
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
  parseMemories,
  parseReport,
  pct,
  recallBlock,
  seconds,
  tasks,
} from "./model";
import type { Memory, Report, Summary } from "./model";
import { CopyButton, CountValue, excerpt, RichText } from "./Experience";
import { MemoryScene } from "./MemoryScene";
import { BENCHMARK_MODEL, REPOSITORY_URL } from "./config";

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
  return { data, error, retry: () => setAttempt((v) => v + 1) };
}
function Mark() {
  return (
    <svg
      className="brand-mark"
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
function SourceLink({
  file,
  children,
}: {
  file: string;
  children: React.ReactNode;
}) {
  return (
    <a
      className="source-link"
      href={`${import.meta.env.BASE_URL}data/${file}`}
      target="_blank"
      rel="noreferrer"
    >
      {children}
      <ArrowUpRight size={15} />
    </a>
  );
}
const agentsOf = (r: Report) =>
  Object.keys(r.byAgent).map(authorName).join(", ") || "not recorded";
const modelOf = (r: Report) => r.model || BENCHMARK_MODEL;

function Hero({
  memories,
  loading,
  failed,
}: {
  memories: Memory[];
  loading: boolean;
  failed: boolean;
}) {
  return (
    <section className="hero" aria-labelledby="hero-title">
      <picture className="hero-photo" aria-hidden="true">
        <source
          media="(max-width: 600px)"
          srcSet={`${import.meta.env.BASE_URL}hero-server-mobile-480.webp 480w, ${import.meta.env.BASE_URL}hero-server-mobile-800.webp 800w`}
          sizes="100vw"
        />
        <img
          src={`${import.meta.env.BASE_URL}hero-server-1920.webp`}
          srcSet={`${import.meta.env.BASE_URL}hero-server-1280.webp 1280w, ${import.meta.env.BASE_URL}hero-server-1920.webp 1920w, ${import.meta.env.BASE_URL}hero-server-2560.webp 2560w`}
          sizes="100vw"
          width={2560}
          height={1440}
          alt=""
          decoding="async"
          fetchPriority="high"
        />
      </picture>
      <div className="wrap">
        <div className="hero-heading">
          <div className="hero-intro">
            <h1 id="hero-title">
              Baton puts saved review rules in the next prompt.
            </h1>
            <p>Notes and review rules, recalled from Meko before each task.</p>
            <div className="hero-actions">
              <a href="#results" className="text-link">
                Inspect the benchmark
                <ArrowDown size={17} />
              </a>
            </div>
          </div>
          <SetupCard />
        </div>
        <MemoryScene memories={memories} loading={loading} failed={failed} />
      </div>
    </section>
  );
}
function Recall({
  memories,
  loading,
  failed,
}: {
  memories: Memory[];
  loading: boolean;
  failed: boolean;
}) {
  const selected = [
      memories.find((m) => isRule(m) && /whole calendar days/i.test(m.text)) ??
        memories.find(isRule),
      memories.find((m) => !isRule(m) && /seeded loans/i.test(m.text)) ??
        memories.find((m) => !isRule(m)),
    ].filter((m): m is Memory => !!m),
    block = recallBlock(selected);
  return (
    <section
      className="recall-section wrap section"
      id="how-it-works"
      aria-labelledby="recall-title"
    >
      <div className="recall-explanation">
        <h2 id="recall-title">Inside the recall block</h2>
        <p>
          Claude recorded the seeded-data test trap. The reviewer recorded the
          calendar-day rule. Baton can include both before a new agent edits{" "}
          <code>overdueLoans</code>.
        </p>
        <ol className="handoff-steps">
          <li>
            <strong>Recall</strong>
            <span>The hook or wrapper fetches relevant entries.</span>
          </li>
          <li>
            <strong>Work</strong>
            <span>The agent checks the notes against the code.</span>
          </li>
          <li>
            <strong>Save</strong>
            <span>Agent notes and reviewer rules return to the datapack.</span>
          </li>
        </ol>
        <p className="small-note">
          This snapshot contains Claude Code notes and automated reviewer rules.
          Codex and Cursor in the diagram show connection paths, not measured
          runs.
        </p>
      </div>
      <div className="recall-document">
        <div className="document-toolbar">
          <span>Prompt excerpt · memory ledger</span>
          {!!selected.length && (
            <CopyButton text={block} label="Copy recall preview" />
          )}
        </div>
        <p className="document-context">
          Baton recall: team knowledge for this repo
        </p>
        {selected.map((m) => (
          <div className="recall-entry" key={m.id}>
            <strong>
              {isRule(m) ? "Binding reviewer rule" : "Earlier agent note"}
            </strong>
            <p>
              <RichText text={excerpt(m)} />
            </p>
            <span>
              {authorName(m.agent)} · {m.id.slice(0, 8)}
            </span>
          </div>
        ))}
        {!selected.length && (
          <p className="empty-state">
            {loading
              ? "Loading recorded entries for the prompt preview…"
              : failed
                ? "The memory ledger could not be loaded. Use Try again above."
                : "No recorded entries available for the prompt preview."}
          </p>
        )}
        {!!selected.length && (
          <details>
            <summary>Read the CLI-formatted recall block</summary>
            <pre tabIndex={0}>{block}</pre>
          </details>
        )}
      </div>
    </section>
  );
}
function Scope({ report: r }: { report: Report }) {
  return (
    <p className="scope">
      {fmt(r.totalRuns)} recorded runs: {fmt(r.conditions.baseline.runs)}{" "}
      without memory, {fmt(r.conditions.meko.runs)} with Meko. Agent:{" "}
      {agentsOf(r)}. Model identifier: {modelOf(r)}. Reviews use automated
      acceptance checks.
    </p>
  );
}

function LearningChart({ report: r }: { report: Report }) {
  const [metric, setMetric] = useState("total");
  const data = useMemo(
    () =>
      [
        ...new Set(
          [...r.learningCurve.baseline, ...r.learningCurve.meko].map(
            (p) => p.n,
          ),
        ),
      ]
        .sort((a, b) => a - b)
        .map((n) => {
          const b = r.learningCurve.baseline.find((p) => p.n === n),
            m = r.learningCurve.meko.find((p) => p.n === n);
          return {
            n,
            baseline:
              metric === "total"
                ? b?.medianTotalTokens
                : b?.medianUncachedTokens,
            meko:
              metric === "total"
                ? m?.medianTotalTokens
                : m?.medianUncachedTokens,
            baseRuns: b?.runs,
            mekoRuns: m?.runs,
            basePass: b?.passRate,
            mekoPass: m?.passRate,
          };
        }),
    [r, metric],
  );
  return (
    <div className="chart-panel">
      <div className="chart-heading">
        <div>
          <h3>Token use across repeated runs</h3>
          <p>
            Median{" "}
            {metric === "total"
              ? "total tokens, including cache"
              : "uncached input tokens"}{" "}
            by run index
          </p>
        </div>
        <ToggleGroup.Root
          className="segmented"
          type="single"
          value={metric}
          onValueChange={(v) => v && setMetric(v)}
          aria-label="Token metric"
        >
          <ToggleGroup.Item value="total">Total tokens</ToggleGroup.Item>
          <ToggleGroup.Item value="uncached">Uncached</ToggleGroup.Item>
        </ToggleGroup.Root>
      </div>
      <div className="chart-legend">
        <span>
          <i className="baseline" />
          Without memory
        </span>
        <span>
          <i />
          With Meko
        </span>
      </div>
      {data.length ? (
        <>
          <div
            className="chart"
            role="img"
            aria-label="Token medians by run index. Exact values and sample counts follow in the chart data table."
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={data}
                margin={{ top: 12, right: 12, bottom: 4, left: 0 }}
                accessibilityLayer
              >
                <CartesianGrid vertical={false} stroke="#d4ded3" />
                <XAxis
                  dataKey="n"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "#52635b", fontSize: 12 }}
                  padding={{ left: 8, right: 8 }}
                />
                <YAxis
                  tickFormatter={(v: number) => compact(v)}
                  tickLine={false}
                  axisLine={false}
                  width={50}
                  tick={{ fill: "#52635b", fontSize: 12 }}
                  domain={[0, "auto"]}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload as (typeof data)[number];
                    return (
                      <div className="chart-tooltip">
                        <strong>Run index {label}</strong>
                        <p>
                          Without memory: {fmt(p.baseline, 0)} tokens ·{" "}
                          {fmt(p.baseRuns)} runs
                        </p>
                        <p>
                          With Meko: {fmt(p.meko, 0)} tokens · {fmt(p.mekoRuns)}{" "}
                          runs
                        </p>
                        <small>
                          {agentsOf(r)}; model {modelOf(r)}
                        </small>
                      </div>
                    );
                  }}
                />
                <Line
                  type="linear"
                  dataKey="baseline"
                  stroke="#657a6c"
                  strokeDasharray="5 5"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  isAnimationActive={false}
                  connectNulls={false}
                />
                <Line
                  type="linear"
                  dataKey="meko"
                  stroke="#25694f"
                  strokeWidth={2.5}
                  dot={{ r: 3 }}
                  isAnimationActive={false}
                  connectNulls={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="chart-footnote">
            Each index pools the same numbered repetition across tasks. Inspect
            the table for sample counts. This chart does not isolate the effect
            of memory.
          </p>
          <details className="chart-data">
            <summary>Inspect chart values and sample counts</summary>
            <div
              className="table-scroll"
              tabIndex={0}
              role="region"
              aria-label="Chart values"
            >
              <table>
                <caption>
                  {agentsOf(r)}; model: {modelOf(r)}. Token medians and pooled
                  pass rates.
                </caption>
                <thead>
                  <tr>
                    <th>Index</th>
                    <th>Condition</th>
                    <th>Runs</th>
                    <th>Tokens</th>
                    <th>Pass rate</th>
                  </tr>
                </thead>
                <tbody>
                  {data.flatMap((p) => [
                    <tr key={`${p.n}-b`}>
                      <td>{p.n}</td>
                      <td>Without memory</td>
                      <td>{fmt(p.baseRuns)}</td>
                      <td>{fmt(p.baseline, 0)}</td>
                      <td>{pct(p.basePass)}</td>
                    </tr>,
                    <tr key={`${p.n}-m`}>
                      <td>{p.n}</td>
                      <td>With Meko</td>
                      <td>{fmt(p.mekoRuns)}</td>
                      <td>{fmt(p.meko, 0)}</td>
                      <td>{pct(p.mekoPass)}</td>
                    </tr>,
                  ])}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : (
        <p className="empty-state">No learning curve in this report.</p>
      )}
    </div>
  );
}
function Results({ report: r, failed }: { report?: Report; failed: boolean }) {
  const metrics: {
    label: string;
    get: (s: Summary) => string;
    note: string;
  }[] = [
    {
      label: "Passed acceptance checks",
      get: (s) => `${fmt(s.passes)} / ${fmt(s.runs)} (${pct(s.passRate)})`,
      note: "All recorded runs",
    },
    {
      label: "Shell commands",
      get: (s) => fmt(s.shellCommands.median),
      note: "Median per run",
    },
    {
      label: "Elapsed time",
      get: (s) => seconds(s.wallMs.median),
      note: "Median per run",
    },
    {
      label: "Total tokens",
      get: (s) => fmt(s.totalTokens.median, 0),
      note: "Median per run, including cache",
    },
    {
      label: "Uncached input tokens",
      get: (s) => fmt(s.uncachedTokens.median, 0),
      note: "Median per run",
    },
    {
      label: "Reported cost",
      get: (s) => dollars(s.costUsd.median),
      note: "Median per run; Claude-reported",
    },
  ];
  return (
    <section
      className="results-section section"
      id="results"
      aria-labelledby="results-title"
    >
      <div className="wrap">
        <div className="section-heading">
          <h2 id="results-title">The benchmark, with its limits</h2>
          <SourceLink file="report.json">Source report</SourceLink>
        </div>
        {r ? (
          <>
            <Scope report={r} />
            <div className="evidence-layout">
              <div className="measurement-sheet">
                <table>
                  <caption>
                    Condition comparison. Sample and model scope shown above.
                  </caption>
                  <thead>
                    <tr>
                      <th>Measurement</th>
                      <th>Without memory</th>
                      <th>With Meko</th>
                    </tr>
                  </thead>
                  <tbody>
                    {metrics.map((m) => (
                      <tr key={m.label}>
                        <th scope="row">
                          {m.label}
                          <small>{m.note}</small>
                        </th>
                        <td>
                          <CountValue value={m.get(r.conditions.baseline)} />
                        </td>
                        <td>
                          <CountValue value={m.get(r.conditions.meko)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="evidence-caution">
                  The pass-rate difference is visible in this export. Uncached
                  tokens and cost do not show the same improvement. Results
                  describe this repo and these tickets.
                </p>
              </div>
              <LearningChart report={r} />
            </div>
            <details className="task-details">
              <summary>
                Compare individual tasks and recall measurements
              </summary>
              <div
                className="table-scroll"
                tabIndex={0}
                role="region"
                aria-label="Results by task"
              >
                <table>
                  <caption>
                    Each pair reads without memory → with Meko. Agent:{" "}
                    {agentsOf(r)}; model: {modelOf(r)}.
                  </caption>
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Runs</th>
                      <th>Pass rate</th>
                      <th>Median shell commands</th>
                      <th>Median time</th>
                      <th>Median tokens</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(r.byTask).map(([id, p]) => (
                      <tr key={id}>
                        <th scope="row">
                          {id} · {tasks[id]?.title ?? id}
                        </th>
                        {[
                          (s: Summary) => fmt(s.runs),
                          (s: Summary) => pct(s.passRate),
                          (s: Summary) => fmt(s.shellCommands.median),
                          (s: Summary) => seconds(s.wallMs.median),
                          (s: Summary) => fmt(s.totalTokens.median, 0),
                        ].map((get, i) => (
                          <td key={i}>
                            {get(p.baseline)} → {get(p.meko)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="recall-measurements">
                With Meko, across {fmt(r.conditions.meko.runs)} runs:{" "}
                {pct(r.conditions.meko.recallHitRate)} recalled a memory; median{" "}
                {fmt(r.conditions.meko.recallMemories.median)} memories and{" "}
                {fmt(r.conditions.meko.recallTokens.median)} tokens per recall.
                Agent: {agentsOf(r)}; model: {modelOf(r)}.
              </p>
            </details>
            <p className="report-date">
              Exported{" "}
              {r.generatedAt
                ? new Date(r.generatedAt).toLocaleString("en-GB", {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: "UTC",
                  }) + " UTC"
                : "at an unrecorded time"}
              . Missing values are shown as N/A.
            </p>
          </>
        ) : (
          <p className="empty-state" role="status">
            {failed
              ? "Benchmark unavailable. Retry the report above."
              : "Loading the benchmark report…"}
          </p>
        )}
      </div>
    </section>
  );
}
function MemoryLedger({
  memories,
  loading,
  failed,
}: {
  memories: Memory[];
  loading: boolean;
  failed: boolean;
}) {
  const [filter, setFilter] = useState("all"),
    [query, setQuery] = useState(""),
    [expanded, setExpanded] = useState(false);
  const filtered = memories.filter(
    (m) =>
      (filter === "all" || author(m.agent) === filter) &&
      `${m.text} ${m.files.join(" ")}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const authors = [...new Set(memories.map((m) => author(m.agent)))];
  return (
    <section
      className="memory-section section wrap"
      id="memory"
      aria-labelledby="memory-title"
    >
      <div className="section-heading">
        <div>
          <h2 id="memory-title">Recorded notes and review rules</h2>
          <p>
            The exported ledger, newest first. Repeated entries are preserved.
          </p>
        </div>
        <SourceLink file="memories.json">Source ledger</SourceLink>
      </div>
      <div className="ledger-controls">
        <ToggleGroup.Root
          className="author-filters"
          type="single"
          value={filter}
          onValueChange={(v) => {
            if (v) {
              setFilter(v);
              setExpanded(false);
            }
          }}
          aria-label="Filter memories by author"
        >
          {["all", ...authors].map((a) => (
            <ToggleGroup.Item value={a} key={a}>
              {a === "all" ? "Everyone" : authorName(a)}
              <span>
                {a === "all"
                  ? memories.length
                  : memories.filter((m) => author(m.agent) === a).length}
              </span>
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
        <label className="search-field">
          <Search size={17} />
          <span className="sr-only">Search memories</span>
          <input
            type="search"
            placeholder="Search entries"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setExpanded(false);
            }}
          />
        </label>
      </div>
      <p className="ledger-count" role="status">
        {loading
          ? "Loading ledger…"
          : failed
            ? "Ledger unavailable"
            : `${filtered.length} matching entries · showing ${Math.min(expanded ? filtered.length : 5, filtered.length)}`}
      </p>
      <div className="ledger-list" aria-busy={loading}>
        {(expanded ? filtered : filtered.slice(0, 5)).map((m) => (
          <article className="memory-row" key={m.id}>
            <div className="memory-meta">
              <strong>{authorName(m.agent)}</strong>
              <span>{isRule(m) ? "Review rule" : "Agent note"}</span>
              <time dateTime={m.createdAt}>
                {Number.isNaN(Date.parse(m.createdAt))
                  ? "Time unavailable"
                  : new Date(m.createdAt).toLocaleString("en-GB", {
                      day: "2-digit",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: "UTC",
                    }) + " UTC"}
              </time>
            </div>
            <div className="memory-body">
              <p>
                <RichText text={excerpt(m)} />
              </p>
              {m.files.length > 0 && (
                <p className="memory-files">{m.files.join(", ")}</p>
              )}
              <details>
                <summary>Read full entry</summary>
                <p>
                  <RichText text={m.text} />
                </p>
                <p className="entry-reference">
                  Memory {m.id}
                  <br />
                  Conversation {m.conversationId || "not recorded"}
                </p>
              </details>
            </div>
          </article>
        ))}
      </div>
      {!loading && !filtered.length && (
        <div className="empty-state">
          <p>
            {failed
              ? "Retry the ledger above to load its entries."
              : memories.length
                ? "No entries match these filters."
                : "No entries in this ledger snapshot."}
          </p>
          {!failed && (query || filter !== "all") && (
            <button
              onClick={() => {
                setFilter("all");
                setQuery("");
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}
      {filtered.length > 5 && (
        <button
          className="show-more"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
        >
          {expanded
            ? "Show fewer entries"
            : `Show all ${filtered.length} entries`}
        </button>
      )}
    </section>
  );
}
const commands = [
  {
    title: "Install from a Baton clone",
    text: "npm install && npm run build\nnpm link -w packages/cli",
  },
  {
    title: "Connect your repo",
    text: 'export MEKO_API_KEY="<your key>"\nbaton init --install-hook',
  },
  {
    title: "Run Codex with recall",
    text: 'baton exec -- codex exec "Add a language field to Book"',
  },
];
function SetupCard() {
  return (
    <section className="setup-card" id="try-it" aria-labelledby="try-title">
      <div className="setup-title">
        <h2 id="try-title">Set up in your repo</h2>
        <a href={REPOSITORY_URL} className="setup-repository">
          <Github size={16} /> GitHub <ArrowUpRight size={14} />
        </a>
      </div>
      <ol className="setup-steps">
        {commands.map((c, i) => (
          <li key={c.title}>
            <div className="setup-step-title">
              <span>{i + 1}</span>
              <h3>{c.title}</h3>
            </div>
            <div className="setup-code">
              <pre>{c.text}</pre>
              <CopyButton text={c.text} label={`Copy: ${c.title}`} />
            </div>
          </li>
        ))}
      </ol>
      <p className="setup-note">
        Node.js 22+. Claude Code recalls before each prompt through the hook.
      </p>
    </section>
  );
}
export default function App() {
  const report = useData("report.json", parseReport),
    memories = useData("memories.json", parseMemories),
    entries = memories.data ?? [];
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="wrap">
          <a className="brand" href="#" aria-label="Baton home">
            <Mark />
            <span>baton.</span>
          </a>
          <nav aria-label="Main navigation">
            <a href="#how-it-works">The handoff</a>
            <a href="#results">Benchmark</a>
            <a href="#memory">Ledger</a>
          </nav>
          <a className="header-cta" href="#try-it">
            Setup
            <ArrowUpRight size={16} />
          </a>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <Hero
          memories={entries}
          loading={!memories.data && !memories.error}
          failed={!!memories.error}
        />
        <div className="resource-errors wrap">
          {[
            { ...report, name: "benchmark report" },
            { ...memories, name: "memory ledger" },
          ]
            .filter((r) => r.error)
            .map((r) => (
              <div className="error-message" role="alert" key={r.name}>
                <p>
                  Could not load the {r.name}. {r.error}
                </p>
                <button onClick={r.retry}>Try again</button>
              </div>
            ))}
        </div>
        <Recall
          memories={entries}
          loading={!memories.data && !memories.error}
          failed={!!memories.error}
        />
        <Results report={report.data} failed={!!report.error} />
        <MemoryLedger
          memories={entries}
          loading={!memories.data && !memories.error}
          failed={!!memories.error}
        />
      </main>
      <footer className="footer wrap">
        <a className="brand" href="#" aria-label="Baton home">
          <Mark />
          <span>baton.</span>
        </a>
        <p>Shared agent memory through Meko by Yugabyte.</p>
        <p className="photo-credit">
          Photo: <a href="https://unsplash.com/@tvick">Taylor Vick</a> /{" "}
          <a href="https://unsplash.com/photos/server-room-with-network-cabinets-aWslrFhs1w4">
            Unsplash
          </a>
        </p>
        <a className="source-link" href={REPOSITORY_URL}>
          Source & documentation <ArrowUpRight size={15} />
        </a>
      </footer>
    </>
  );
}
