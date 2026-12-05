"use client";

import { motion } from "framer-motion";
import type { Alert, MatchInfo, MatchState, NormalAlert, Ping } from "@/lib/types";
import type { TurningPoint } from "@/lib/recap";
import { clockLabel, durationLabel } from "@/lib/recap";
import { shortName } from "@/lib/teams";
import { displayName } from "@/lib/players";
import { BellIcon, CheckIcon, PowerIcon, RestartIcon, XIcon } from "./Icons";

interface Props {
  info: MatchInfo;
  states: MatchState[];
  clock: number[];
  pings: Ping[];
  alerts: Record<string, Alert>;
  normal: NormalAlert[];
  watchedSec: number;
  turning: TurningPoint[];
  onReplay: () => void;
  onEdit: () => void;
  onPing: (p: Ping) => void;
}

export default function Recap({ info, states, clock, pings, alerts, normal, watchedSec, turning, onReplay, onEdit, onPing }: Props) {
  const switchOns = pings.filter((p) => p.kind === "switch-on").length;
  const totalSec = clock[clock.length - 1];
  const caught = turning.filter((t) => t.status === "caught").length;
  const missed = turning.filter((t) => t.status === "missed").length;
  const relaxed = pings.some((p) => p.kind === "relax");

  // Only a swing above the fan's threshold that we failed to ping counts against us; deliberate skips don't.
  let headline: string;
  if (switchOns === 0) headline = "Switch On stayed silent. Nothing in this match was worth your time.";
  else if (missed > 0) headline = `and caught ${caught} of the ${caught + missed} swings that mattered to you.`;
  else if (relaxed) headline = "Switch On told you to relax once the match was decided.";
  else if (turning.length > 0 && caught === turning.length) headline = "and still caught every turning point.";
  else if (turning.length === 0) headline = "and nothing that mattered happened while you were away.";
  else headline = "and caught every swing that crossed your threshold.";
  // the relax headline is its own sentence
  const joiner = missed === 0 && relaxed ? ". " : ", ";

  return (
    <motion.section initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mx-auto w-full max-w-3xl">
      <div className="text-xs uppercase tracking-wider text-muted">
        Recap · {info.title} · {info.outcomeText}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="glass rounded-3xl p-5">
          <div className="flex items-center gap-2 text-sm text-muted">
            <BellIcon /> Normal score app
          </div>
          <div className="tabular mt-2 text-5xl font-semibold text-hot">{normal.length}</div>
          <div className="text-sm text-muted">alerts</div>
        </div>
        <div className="rounded-3xl border border-accent/40 bg-accent/[0.07] p-5">
          <div className="flex items-center gap-2 text-sm text-accent">
            <PowerIcon className="h-4 w-4" /> Switch On
          </div>
          <div className="tabular mt-2 text-5xl font-semibold text-accent">{switchOns}</div>
          <div className="text-sm text-muted">
            ping{switchOns === 1 ? "" : "s"}
            {pings.some((p) => p.kind === "relax") && " + 1 “you can relax”"}
          </div>
        </div>
      </div>

      <p className="mt-6 text-2xl font-semibold leading-snug tracking-tight sm:text-3xl">
        {switchOns > 0 ? (
          <>
            You watched <span className="text-accent">{durationLabel(watchedSec)}</span> instead of {durationLabel(totalSec)}
            {joiner}
            <span className="text-ink/90">{headline}</span>
          </>
        ) : (
          headline
        )}
      </p>
      <p className="mt-2 text-xs text-muted">
        Match time uses a simulated clock (Cricsheet has no timestamps): ~38 s a ball, 45 s between overs, 20 min innings break.
      </p>

      {pings.length > 0 && (
        <div className="mt-8">
          <h3 className="text-sm font-medium uppercase tracking-wider text-muted">Your pings</h3>
          <ol className="mt-3 space-y-2">
            {pings.map((p) => {
              const s = states[p.ballIdx];
              const a = alerts[`${p.kind}-${p.ballIdx}`];
              return (
                <li key={`${p.kind}-${p.ballIdx}`}>
                  <button onClick={() => onPing(p)} className="glass flex w-full items-start gap-3 rounded-2xl p-3 text-left hover:border-white/20">
                    <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ${p.kind === "relax" ? "bg-calm/20 text-calm" : "bg-accent/20 text-accent"}`}>
                      <PowerIcon className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="font-semibold">{a?.title ?? "…"}</span>
                        <span className="tabular text-xs text-muted">
                          {clockLabel(clock[p.ballIdx])} PM · {shortName(s.battingTeam)} {s.score}/{s.wickets} ({s.overs})
                        </span>
                      </span>
                      <span className="mt-0.5 block text-sm text-ink/85">{a?.body}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      <div className="mt-8">
        <h3 className="text-sm font-medium uppercase tracking-wider text-muted">Biggest swings in the match</h3>
        {turning.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No 6-ball swing in win chance of 15 points or more. A quiet game.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {turning.map((t) => {
              const s = states[t.ballIdx];
              const wk = s.lastBall.wickets[0];
              const label =
                t.status === "caught"
                  ? "You saw it"
                  : t.status === "missed"
                    ? "Missed"
                    : t.skipReason === "decided"
                      ? "Skipped: match was already decided"
                      : "Skipped: not tense enough for you";
              return (
                <li key={t.ballIdx} className="flex items-center gap-3 rounded-2xl border border-line p-3 text-sm">
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${
                      t.status === "caught" ? "bg-accent/20 text-accent" : t.status === "missed" ? "bg-hot/15 text-hot" : "bg-white/5 text-muted"
                    }`}
                  >
                    {t.status === "caught" ? <CheckIcon /> : t.status === "missed" ? <XIcon /> : <span aria-hidden>–</span>}
                  </span>
                  <span className="flex-1">
                    <span className="font-medium">
                      Inn {t.innings}, {t.overs} ov: {shortName(s.battingTeam)} {s.score}/{s.wickets}
                    </span>
                    <span className="text-muted">
                      {" "}
                      · win chance swung {Math.round(t.swing * 100)} pts in 6 balls{wk ? ` · ${displayName(wk.playerOut)} ${wk.kind}` : ""}
                    </span>
                  </span>
                  <span className={`max-w-[9rem] text-right text-xs ${t.status === "caught" ? "text-accent" : t.status === "missed" ? "text-hot" : "text-muted"}`}>
                    {label}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="mt-8 flex flex-wrap gap-3">
        <button onClick={onReplay} className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-semibold text-bg hover:bg-white">
          <RestartIcon className="h-4 w-4" /> Replay
        </button>
        <button onClick={onEdit} className="inline-flex items-center gap-2 rounded-full border border-line px-5 py-2.5 text-sm font-semibold hover:border-white/25">
          Try another fan or match
        </button>
      </div>
    </motion.section>
  );
}
