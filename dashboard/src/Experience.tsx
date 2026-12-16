import { useEffect, useId, useMemo, useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "motion/react";
import NumberFlow from "@number-flow/react";
import {
  ArrowDown,
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  RotateCcw,
  Terminal,
} from "lucide-react";
import { isRule, recallBlock } from "./model";
import type { Memory } from "./model";

const ease = [0.16, 1, 0.3, 1] as const;

export function RichText({ text }: { text: string }) {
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
          setStatus("Select and copy the text");
        }
      }}
    >
      {status === "Copied" ? <Check size={15} /> : <Copy size={15} />}
      <span aria-live="polite">{status || "Copy"}</span>
    </button>
  );
}

export function AnimatedNumber({
  value,
  suffix = "",
  signed = false,
  digits = 1,
}: {
  value: number | null | undefined;
  suffix?: string;
  signed?: boolean;
  digits?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const visible = useInView(ref, { once: true, amount: 0.6 });
  const reduce = useReducedMotion();
  return (
    <span ref={ref} className="animated-number">
      <span className="sr-only">
        {value == null
          ? "Unavailable"
          : `${signed && value > 0 ? "+" : ""}${value}${suffix}`}
      </span>
      {value == null ? (
        <span aria-hidden="true">N/A</span>
      ) : (
        <NumberFlow
          locales="en-US"
          aria-hidden="true"
          value={visible || reduce ? value : 0}
          suffix={suffix}
          animated={!reduce}
          format={{
            maximumFractionDigits: digits,
            signDisplay: signed ? "exceptZero" : "auto",
          }}
          transformTiming={{
            duration: 900,
            easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        />
      )}
    </span>
  );
}

// Excerpts are verbatim, selected at sentence boundaries from the runtime ledger.
function excerpt(memory?: Memory) {
  if (!memory) return "No entry in this snapshot.";
  const text = memory.text.replace(
    /^\[review\]\s*Code review of .*?\(.*?\):\s*/i,
    "",
  );
  return text.split(/(?<=\.)\s/)[0];
}

export function Handoff({
  memories,
  loading,
  failed,
}: {
  memories: Memory[];
  loading: boolean;
  failed: boolean;
}) {
  const note = memories.find((memory) => !isRule(memory));
  const rule = memories.find(isRule);
  const reduce = useReducedMotion();
  const [replay, setReplay] = useState(0);
  const [phase, setPhase] = useState(0);
  const ready = !loading && memories.length > 0;
  useEffect(() => {
    setPhase(!ready || reduce ? 5 : 0);
  }, [ready, reduce, replay]);
  const arrival = (delay: number, y: number) => ({
    initial: { opacity: ready && !reduce ? 0 : 1, y: ready && !reduce ? y : 0 },
    animate: { opacity: 1, y: 0 },
    transition: {
      duration: !ready || reduce ? 0 : 0.55,
      delay: !ready || reduce ? 0 : delay,
      ease,
    },
  });
  const sequenceKey = `${ready}-${reduce}-${replay}`;
  const final = reduce || !ready;
  const state = final ? 5 : phase;
  const id = useId();
  return (
    <figure
      className="handoff handoff-story"
      data-phase={state}
      data-replay={replay}
      aria-labelledby={`${id}-title`}
    >
      <div className="handoff-top">
        <figcaption id={`${id}-title`}>A lesson crosses sessions.</figcaption>
        <button
          className="replay-button"
          disabled={!ready || (!reduce && phase < 5)}
          onClick={() => setReplay((value) => value + 1)}
          aria-label="Replay handoff animation"
        >
          <RotateCcw size={13} /> Replay
        </button>
      </div>
      <div className="session-line">
        <span className="session-monogram">C</span>
        <strong>Claude Code</strong>
        <span>{state < 1 ? "Session ending" : "Session ended"}</span>
        <Check size={15} />
      </div>
      <div className="story-connector">
        <ArrowDown size={14} />
        <span>Save the lesson. Keep the review.</span>
      </div>
      <div className="shared-memory">
        <div className="memory-title">
          <strong>Meko</strong>
          <span>Shared team memory</span>
          <span className="memory-persist">Persists</span>
        </div>
        <motion.div
          key={`note-${sequenceKey}`}
          className={`memory-slip note-slip ${loading ? "skeleton" : ""}`}
          {...arrival(0.45, -20)}
          onAnimationComplete={() => {
            if (ready && !reduce) setPhase(1);
          }}
        >
          <span>Agent note</span>
          <p>
            <RichText
              text={
                loading
                  ? "Loading a note from the ledger."
                  : failed
                    ? "Memory ledger unavailable. Retry below."
                    : excerpt(note)
              }
            />
          </p>
        </motion.div>
        <motion.div
          key={`rule-${sequenceKey}`}
          className={`memory-slip rule-slip ${loading ? "skeleton" : ""}`}
          {...arrival(1.1, -16)}
          onAnimationComplete={() => {
            if (ready && !reduce) setPhase(3);
          }}
        >
          <span>Reviewer rule</span>
          <p>
            <RichText
              text={
                loading
                  ? "Loading a reviewer rule."
                  : failed
                    ? "Review rules could not be loaded."
                    : excerpt(rule)
              }
            />
          </p>
        </motion.div>
      </div>
      <div className="story-connector">
        <ArrowDown size={14} />
        <span>
          {state < 3
            ? "Ready for the next session"
            : "Recall before writing code"}
        </span>
      </div>
      <div className="codex-prompt">
        <div className="session-line">
          <span className="session-monogram codex-monogram">&gt;_</span>
          <strong>Codex</strong>
          <span>{state < 3 ? "Next session" : "New session started"}</span>
        </div>
        <div className="prompt-slot">
          <motion.div
            key={`prompt-${sequenceKey}`}
            className="prompt-recall"
            tabIndex={0}
            role="region"
            aria-label="Recalled ledger excerpts in the Codex prompt"
            {...arrival(2.3, -16)}
            onAnimationComplete={() => {
              if (ready && !reduce) setPhase(4);
            }}
          >
            <span>Baton recall</span>
            <p>
              <RichText
                text={failed ? "Recall preview unavailable." : excerpt(note)}
              />
            </p>
            <p>
              <RichText
                text={failed ? "Retry the memory ledger below." : excerpt(rule)}
              />
            </p>
          </motion.div>
        </div>
        <div className="prompt-checks">
          <span className="checks-idle">
            {state < 4 ? "Waiting for context" : "Applying team knowledge"}
          </span>
          <motion.span
            key={`checks-${sequenceKey}`}
            className="handoff-check"
            {...arrival(3.8, 6)}
            onAnimationComplete={() => {
              if (ready && !reduce) setPhase(5);
            }}
          >
            <Check size={13} /> Tests <Check size={13} /> Team rules
          </motion.span>
        </div>
      </div>
      <p className="story-caption" aria-live="off">
        Illustrated handoff. Real ledger excerpts.
      </p>
      <span className="sr-only">
        Claude Code ends a session. Its note and a reviewer rule persist in
        Meko. A new Codex session receives the recall block before work, then
        completes its checks. This illustrates the mechanism, not a measured
        Codex run.
      </span>
    </figure>
  );
}

function WorkflowStep({
  index,
  title,
  children,
  active,
  activate,
}: {
  index: number;
  title: string;
  children: React.ReactNode;
  active: boolean;
  activate: () => void;
}) {
  const ref = useRef<HTMLLIElement>(null);
  const inView = useInView(ref, { margin: "-35% 0px -35% 0px" });
  useEffect(() => {
    if (inView) activate();
  }, [inView, activate]);
  return (
    <li ref={ref} data-active={active}>
      <h3>
        <button
          onClick={activate}
          aria-pressed={active}
          aria-controls="workflow-recall"
        >
          <span className="step-number">{index + 1}</span>
          <span className="step-title">{title}</span>
          <ArrowRight size={18} />
        </button>
      </h3>
      <p>{children}</p>
    </li>
  );
}

export function HowItWorks({
  memories,
  loading,
  failed,
}: {
  memories: Memory[];
  loading: boolean;
  failed: boolean;
}) {
  const [active, setActive] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const reduce = useReducedMotion();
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
    : [...rules.slice(0, 1), ...notes.slice(0, 1)];
  const labels = [
    "Recall before the task",
    "Leave a note after",
    "Make the review stick",
  ];
  const activateSteps = useMemo(
    () => [() => setActive(0), () => setActive(1), () => setActive(2)],
    [],
  );
  const segments = [
    {
      label: "Context in the prompt",
      text: "Baton recall: team knowledge for this repo that is not written down in the code (most relevant first).",
    },
    {
      label: "Notes from earlier agents",
      text:
        entries
          .filter((memory) => !isRule(memory))
          .map((memory) => memory.text)
          .join("\n\n") || "No agent notes in this snapshot.",
    },
    {
      label: "Binding rules from code reviews",
      text:
        entries
          .filter(isRule)
          .map((memory) => memory.text)
          .join("\n\n") || "No review rules in this snapshot.",
    },
  ];
  return (
    <section
      className="how-section section wrap"
      id="how-it-works"
      aria-labelledby="how-title"
    >
      <div className="section-heading how-heading">
        <h2 id="how-title">
          The work resets.
          <br />
          The knowledge stays.
        </h2>
        <p className="section-intro">
          Recall before. Note after. Review once.
          <br />A fresh session picks up the team's experience.
        </p>
      </div>
      <div className="how-layout">
        <ol className="workflow">
          <WorkflowStep
            index={0}
            title={labels[0]}
            active={active === 0}
            activate={activateSteps[0]}
          >
            A Claude Code hook or <code>baton exec</code> puts relevant team
            knowledge in the prompt.
          </WorkflowStep>
          <WorkflowStep
            index={1}
            title={labels[1]}
            active={active === 1}
            activate={activateSteps[1]}
          >
            The agent saves what it learned to Meko: gotchas, decisions, and the
            reason behind them.
          </WorkflowStep>
          <WorkflowStep
            index={2}
            title={labels[2]}
            active={active === 2}
            activate={activateSteps[2]}
          >
            Reviewer comments become binding rules. The next agent reads them
            before writing code.
          </WorkflowStep>
        </ol>
        <div className="recall-panel" id="workflow-recall">
          <div className="recall-toolbar">
            <span>
              <Terminal size={16} /> What the next agent reads
            </span>
            <CopyButton
              text={recallBlock(entries)}
              label="Copy the recall example"
            />
          </div>
          <div className="recall-step-label">
            <span>Prompt focus</span>
            <strong>{labels[active]}</strong>
          </div>
          <div
            className="recall-segments"
            data-expanded={expanded}
            aria-busy={loading}
          >
            {segments.map((segment, index) => (
              <div
                key={segment.label}
                className="recall-segment"
                data-active={active === index}
              >
                <motion.div
                  className="recall-highlight"
                  initial={false}
                  animate={{ opacity: active === index ? 1 : 0 }}
                  transition={{ duration: reduce ? 0 : 0.2 }}
                />
                <strong>{segment.label}</strong>
                <p className={loading ? "skeleton" : ""}>
                  <RichText
                    text={
                      loading
                        ? "Loading team knowledge from the memory ledger."
                        : failed
                          ? "Memory ledger unavailable. Use Try again above to reload it."
                          : segment.text
                    }
                  />
                </p>
              </div>
            ))}
          </div>
          <div className="recall-footer">
            <span>
              Real entries. Preview of CLI recall.
              <br />
              Copy for the full, attributed block.
            </span>
            <button
              onClick={() => setExpanded(!expanded)}
              aria-expanded={expanded}
            >
              {expanded ? "Show less" : "All entries"}
              <ChevronDown size={15} className={expanded ? "rotated" : ""} />
            </button>
          </div>
        </div>
      </div>
      <a className="inline-link" href="#memory">
        Meet the shared memory <ArrowRight size={17} />
      </a>
    </section>
  );
}

export function EvidenceSkeleton({ failed }: { failed: boolean }) {
  return (
    <div className="evidence-placeholder" aria-busy={!failed}>
      <div className="chart-panel">
        <h3>{failed ? "Benchmark unavailable" : "Loading the benchmark"}</h3>
        <p>
          {failed
            ? "Use Try again above to reload the report."
            : "Reading the recorded runs and recall evidence."}
        </p>
        <div className="chart-skeleton skeleton" />
      </div>
      <div className="table-skeleton skeleton" />
    </div>
  );
}
