import { Component, lazy, Suspense, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Pause, Play } from "lucide-react";
import type { Memory } from "./model";
import { isRule } from "./model";

const Scene = lazy(() => import("./Scene3D"));
const phases = [
  "Claude Code saves a note",
  "A reviewer rule lands in memory",
  "Codex recalls before the task",
  "Cursor and MCP clients recall",
];

class SceneBoundary extends Component<
  { children: ReactNode; fallback: ReactNode; onError: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function MemoryScene({
  memories,
  loading,
  failed,
}: {
  memories: Memory[];
  loading: boolean;
  failed: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [paused, setPaused] = useState(false);
  const [phase, setPhase] = useState(2);
  const [ready, setReady] = useState(false);
  const [lost, setLost] = useState(false);
  const [policy, setPolicy] = useState({
    small: window.matchMedia("(max-width: 760px)").matches,
    reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  });
  const forceLive =
    new URLSearchParams(location.search).get("scene") === "live";
  const [webgl] = useState(() => {
    if ((policy.small || policy.reduced) && !forceLive) return false;
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2");
      const works = !!gl;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
      return works;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { threshold: 0.05 },
    );
    if (ref.current) observer.observe(ref.current);
    const visibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", visibility);
    const small = matchMedia("(max-width: 760px)"),
      reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () =>
      setPolicy({ small: small.matches, reduced: reduced.matches });
    small.addEventListener("change", change);
    reduced.addEventListener("change", change);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      small.removeEventListener("change", change);
      reduced.removeEventListener("change", change);
    };
  }, []);
  const live =
    webgl && !lost && ((!policy.small && !policy.reduced) || forceLive);
  const active = live && visible && !hidden && !paused;
  const entry =
    phase === 0 ? memories.find((m) => !isRule(m)) : memories.find(isRule);
  const frame = (
    <img
      className="scene-poster"
      style={{ opacity: live && ready ? 0 : 1 }}
      decoding="async"
      src={`${import.meta.env.BASE_URL}memory-scene${policy.small ? "-mobile" : ""}.png`}
      alt="Claude Code writes a note and a reviewer adds a rule to Team memory, a Meko datapack. Codex reads through baton exec; Cursor and any MCP client read through the Meko MCP server."
      width={policy.small ? 700 : 2480}
      height={policy.small ? 640 : 576}
    />
  );
  return (
    <figure
      ref={ref}
      className="memory-scene"
      data-running={active}
      data-phase={phase}
      data-ready={ready}
    >
      <div className="scene-stage">
        {frame}
        {live && (
          <SceneBoundary fallback={null} onError={() => setLost(true)}>
            <Suspense fallback={null}>
              <Scene
                active={active}
                small={policy.small}
                onPhase={setPhase}
                onReady={() => setReady(true)}
                onLost={() => setLost(true)}
              />
            </Suspense>
          </SceneBoundary>
        )}
      </div>
      <figcaption className="scene-caption">
        <div>
          <strong>
            {live
              ? phases[phase]
              : "Saved notes and rules reach the next agent"}
          </strong>
          <span>Illustrated handoff · shared Meko datapack</span>
        </div>
        {live && (
          <button
            className="scene-pause"
            onClick={() => setPaused((p) => !p)}
            aria-label={paused ? "Play memory handoff" : "Pause memory handoff"}
          >
            {paused ? <Play size={14} /> : <Pause size={14} />}
            {paused ? "Play" : "Pause"}
          </button>
        )}
      </figcaption>
      <p className="scene-source">
        {loading ? (
          "Loading the campaign ledger…"
        ) : failed ? (
          "Ledger unavailable. Retry below to inspect the source entries."
        ) : entry ? (
          <>
            <span>{phase === 0 ? "Agent note" : "Saved rule"}</span>{" "}
            {entry.text.replace(/^\[review\]\s*/i, "")}
          </>
        ) : (
          "No saved entries in this snapshot."
        )}
      </p>
    </figure>
  );
}
