import { useEffect, useRef, useState } from "react";
import { Copy } from "lucide-react";
import type { Memory } from "./model";

export function CountValue({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [progress, setProgress] = useState(1);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min((now - start) / 550, 1);
        setProgress(1 - (1 - t) ** 3);
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    if (ref.current) observer.observe(ref.current);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  const display =
    progress === 1
      ? value
      : value.replace(/[\d,]+(?:\.\d+)?/g, (number) => {
          const digits = number.split(".")[1]?.length ?? 0;
          return (Number(number.replaceAll(",", "")) * progress).toLocaleString(
            "en-US",
            { minimumFractionDigits: digits, maximumFractionDigits: digits },
          );
        });
  return (
    <span ref={ref}>
      <span className="sr-only">{value}</span>
      <span aria-hidden="true">{display}</span>
    </span>
  );
}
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
      data-copied={status === "Copied"}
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
