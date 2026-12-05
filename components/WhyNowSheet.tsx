"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";
import type { Alert, Ping } from "@/lib/types";
import { XIcon } from "./Icons";

const TRIGGER_LABEL: Record<string, string> = {
  CLOSE_FINISH: "Close finish",
  LAST_OVER: "Last over",
  MILESTONE: "Milestone",
  HAT_TRICK_BALL: "Hat-trick ball",
  COLLAPSE: "Collapse",
  FAVOURITE_PLAYER_IN: "Your player",
};

const SOURCE_LABEL: Record<Alert["source"], string> = {
  ai: "Written live by Claude Haiku",
  cache: "Written by Claude Haiku (precomputed)",
  template: "Template copy (no AI key)",
};

interface Props {
  ping: Ping | null;
  alert: Alert | undefined;
  threshold: number;
  clock: string;
  onClose: () => void;
}

export default function WhyNowSheet({ ping, alert, threshold, clock, onClose }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <AnimatePresence>
      {ping && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="why-title"
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 34 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-line bg-surface p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs uppercase tracking-wider text-muted">
                  Why now · {ping.overs} ov, innings {ping.innings} · {clock}
                </div>
                <h2 id="why-title" className="mt-1 text-lg font-semibold">
                  {alert?.title ?? "…"}
                </h2>
                <p className="mt-1 text-sm text-ink/90">{alert?.body}</p>
              </div>
              <button onClick={onClose} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/5 text-muted hover:text-ink" aria-label="Close">
                <XIcon />
              </button>
            </div>

            {alert?.whyNow && <p className="mt-3 rounded-xl bg-accent/10 px-3 py-2 text-sm text-ink">{alert.whyNow}</p>}

            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <Metric k="Tension" v={ping.tension} />
              <Metric k="For you" v={ping.personalScore} hi />
              <Metric k="Threshold" v={threshold} />
            </div>

            {ping.triggers.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {ping.triggers.map((t, k) => (
                  <span key={k} className="rounded-full border border-warm/40 bg-warm/10 px-2.5 py-0.5 text-xs text-warm">
                    {TRIGGER_LABEL[t.type] ?? t.type}
                  </span>
                ))}
              </div>
            )}

            <div className="mt-4">
              <div className="text-xs font-medium uppercase tracking-wider text-muted">What the tension engine saw</div>
              <ul className="mt-2 space-y-1.5 text-sm">
                {ping.reasons.map((r, k) => (
                  <li key={k} className="flex gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>
            <p className="mt-4 text-[11px] text-muted">
              Decision: deterministic tension engine. Wording: {alert ? SOURCE_LABEL[alert.source] : "loading"}.
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Metric({ k, v, hi }: { k: string; v: number; hi?: boolean }) {
  return (
    <div className={`rounded-xl border px-2 py-2 ${hi ? "border-accent/50 bg-accent/10" : "border-line"}`}>
      <div className="tabular text-xl font-semibold">{v}</div>
      <div className="text-[10px] uppercase tracking-wider text-muted">{k}</div>
    </div>
  );
}
