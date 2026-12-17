import { useEffect, useId, useRef, useState } from "react";
import {
  motion,
  useAnimationFrame,
  useInView,
  useReducedMotion,
} from "motion/react";
import { Copy } from "lucide-react";
import { isRule } from "./model";
import type { Memory } from "./model";

export function RichText({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(`[^`]+`)/g)
        .map((part, i) =>
          part.startsWith("`") && part.endsWith("`") ? (
            <code key={i}>{part.slice(1, -1)}</code>
          ) : (
            part
          ),
        )}
    </>
  );
}
export function CopyButton({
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
          setStatus("Select text to copy");
        }
      }}
    >
      <Copy size={15} />
      <span role="status">{status || "Copy"}</span>
    </button>
  );
}
export function excerpt(memory?: Memory) {
  if (!memory) return "No entry in this snapshot.";
  return memory.text
    .replace(/^\[review\]\s*Code review of .*?\(.*?\):\s*/i, "")
    .split(/(?<=\.)\s/)[0];
}
type Point = [number, number];
const stages = [
  "Claude Code saves a note",
  "A reviewer rule is saved",
  "Codex recalls before the task",
  "Cursor recalls through MCP",
];

// One paused clock drives the transport diagram. This illustration makes no writes.
export function Handoff({
  memories,
  loading,
  failed,
}: {
  memories: Memory[];
  loading: boolean;
  failed: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const visible = useInView(ref, { amount: 0.1 });
  const reduced = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const [small, setSmall] = useState(
    () => window.matchMedia("(max-width: 600px)").matches,
  );
  const [frame, setFrame] = useState(0);
  const clock = useRef(0),
    lastPaint = useRef(0);
  const uid = useId();
  const note = memories.find((m) => !isRule(m)),
    rule = memories.find(isRule);
  const running = visible && !reduced && !paused && !!note && !!rule;
  useEffect(() => {
    const media = window.matchMedia("(max-width: 600px)");
    const update = () => setSmall(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useAnimationFrame((_, delta) => {
    if (!running || document.hidden) return;
    clock.current = (clock.current + Math.min(delta, 64)) % 9600;
    if (
      clock.current < lastPaint.current ||
      clock.current - lastPaint.current >= 32
    ) {
      lastPaint.current = clock.current;
      setFrame(clock.current / 9600);
    }
  });
  const t = reduced ? 0.66 : frame;
  const stage = t < 0.24 ? 0 : t < 0.44 ? 1 : t < 0.68 ? 2 : 3;
  const W = small ? 360 : 1000,
    H = small ? 356 : 320;
  const center: Point = small ? [180, 178] : [500, 152];
  const agents = small
    ? [
        { name: "Claude Code", via: "Baton hook", p: [76, 47] as Point },
        { name: "Codex", via: "baton exec", p: [284, 47] as Point },
        { name: "Cursor", via: "Meko MCP server", p: [76, 310] as Point },
        {
          name: "any MCP client",
          via: "Meko MCP server",
          p: [284, 310] as Point,
        },
      ]
    : [
        { name: "Claude Code", via: "Baton hook", p: [139, 65] as Point },
        { name: "Codex", via: "baton exec", p: [861, 65] as Point },
        { name: "Cursor", via: "Meko MCP server", p: [139, 252] as Point },
        {
          name: "any MCP client",
          via: "Meko MCP server",
          p: [861, 252] as Point,
        },
      ];
  const reviewer: Point = small ? [180, 96] : [500, 32];
  const transfers = [
    {
      from: agents[0].p,
      to: center,
      start: 0.03,
      end: 0.2,
      label: "note",
      entry: note,
    },
    {
      from: small ? ([180, 101] as Point) : reviewer,
      to: small ? ([180, 135] as Point) : center,
      start: 0.25,
      end: 0.4,
      label: "rule",
      entry: rule,
    },
    {
      from: center,
      to: agents[1].p,
      start: 0.46,
      end: 0.64,
      label: "recall",
      entry: note,
    },
    {
      from: center,
      to: agents[2].p,
      start: 0.7,
      end: 0.89,
      label: "recall",
      entry: rule,
    },
    {
      from: center,
      to: agents[3].p,
      start: 0.7,
      end: 0.89,
      label: "recall",
      entry: note,
    },
  ];
  const saved = reduced
    ? memories.length
    : Math.max(0, memories.length - (note ? 1 : 0) - (rule ? 1 : 0)) +
      (t >= 0.2 && note ? 1 : 0) +
      (t >= 0.4 && rule ? 1 : 0);
  return (
    <figure
      ref={ref}
      className="memory-network"
      data-running={running}
      data-stage={stage}
      aria-labelledby={`${uid}-caption`}
    >
      <svg
        className="network-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-labelledby={`${uid}-title ${uid}-desc`}
      >
        <title id={`${uid}-title`}>
          Coding agents read and write one Team memory
        </title>
        <desc id={`${uid}-desc`}>
          Claude Code connects through the Baton hook. Codex uses baton exec.
          Cursor and any MCP client use the Meko MCP server. A note and a
          reviewer rule are saved, then recalled. Text comes from the recorded
          memory ledger.
        </desc>
        <g className="network-lines">
          {agents.map((a) => (
            <path
              key={a.name}
              d={`M${a.p[0]},${a.p[1]} L${center[0]},${center[1]}`}
            />
          ))}
          <path
            d={`M${reviewer[0]},${reviewer[1]} L${center[0]},${center[1]}`}
          />
        </g>
        {!reduced &&
          transfers.map((p, i) => {
            const progress = Math.max(
              0,
              Math.min(1, (t - p.start) / (p.end - p.start)),
            );
            const show = !!p.entry && t >= p.start && t <= p.end;
            const x = p.from[0] + (p.to[0] - p.from[0]) * progress,
              y = p.from[1] + (p.to[1] - p.from[1]) * progress;
            return (
              <motion.g
                key={i}
                transform={`translate(${x} ${y})`}
                opacity={show ? 1 : 0}
                className="travelling-packet"
              >
                <title>{excerpt(p.entry)}</title>
                <rect x="-27" y="-11" width="54" height="22" rx="3" />
                <text textAnchor="middle" y="4">
                  {p.label}
                </text>
              </motion.g>
            );
          })}
        <rect
          x={reviewer[0] - (small ? 44 : 55)}
          y={reviewer[1] - (small ? 17 : 27)}
          width={small ? 88 : 110}
          height={small ? 22 : 28}
          rx="3"
          className="reviewer-node"
        />
        <text
          x={reviewer[0]}
          y={reviewer[1] - (small ? 2 : 8)}
          textAnchor="middle"
          className="reviewer-label"
        >
          reviewer rule
        </text>
        {agents.map((a, i) => (
          <g key={a.name} transform={`translate(${a.p[0]} ${a.p[1]})`}>
            <rect
              x={small ? -69 : -100}
              y="-27"
              width={small ? 138 : 200}
              height="58"
              rx="6"
              className={`agent-node ${(stage === 0 && i === 0) || (stage === 2 && i === 1) || (stage === 3 && i === 2) ? "active" : ""}`}
            />
            <text textAnchor="middle" y="-3" className="agent-name">
              {a.name}
            </text>
            <text textAnchor="middle" y="17" className="agent-via">
              {a.via}
            </text>
          </g>
        ))}
        <g transform={`translate(${center[0]} ${center[1]})`}>
          <rect
            x={small ? -83 : -120}
            y="-43"
            width={small ? 166 : 240}
            height={small ? 112 : 96}
            rx="10"
            className="memory-node"
          />
          <g
            transform="translate(-11 -30)"
            className="memory-mark"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M0 5 11 0 22 5 11 10Z M0 11 11 16 22 11 M0 17 11 22 22 17" />
          </g>
          <text textAnchor="middle" y="12" className="memory-name">
            Team memory
          </text>
          <text textAnchor="middle" y="32" className="memory-sub">
            Meko datapack
          </text>
          <text
            textAnchor="middle"
            y={small ? 52 : 73}
            className="memory-count"
            opacity={
              reduced ? 1 : t > 0.95 ? (1 - t) / 0.05 : Math.min(1, t / 0.03)
            }
          >
            {loading
              ? "Loading ledger"
              : failed
                ? "Ledger unavailable"
                : `Replay · ${saved}/${memories.length} ledger entries`}
          </text>
        </g>
      </svg>
      <div className="network-caption">
        <figcaption id={`${uid}-caption`}>
          {reduced
            ? "Saved notes and rules ready for recall."
            : loading
              ? "Loading recorded notes…"
              : failed
                ? "Reload the ledger to see recorded excerpts."
                : stages[stage]}
          <span>Illustration using recorded notes, not live activity.</span>
        </figcaption>
        {!reduced && (
          <button
            className="motion-toggle"
            onClick={() => setPaused((v) => !v)}
            aria-pressed={paused}
          >
            {paused ? "Resume" : "Pause"} cycle
          </button>
        )}
      </div>
      <div className="packet-source">
        <span>
          {stage === 1 || stage === 3 ? "Reviewer rule" : "Claude Code note"}
        </span>
        <p>
          <RichText text={excerpt(stage === 1 || stage === 3 ? rule : note)} />
        </p>
        <details>
          <summary>Read both source entries</summary>
          <p>
            <RichText text={note?.text ?? "No agent note recorded."} />
          </p>
          <p>
            <RichText text={rule?.text ?? "No reviewer rule recorded."} />
          </p>
        </details>
      </div>
    </figure>
  );
}
