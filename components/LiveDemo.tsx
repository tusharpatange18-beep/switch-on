"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { Alert, Ping, Prefs } from "@/lib/types";
import { getDemoMatch } from "@/lib/matches";
import { runMatch } from "@/lib/pipeline";
import { buildAlertInput, templateAlert } from "@/lib/alerts";
import { clockLabel, clockTimeline, turningPoints, watchedSeconds, watchingRanges } from "@/lib/recap";
import { shortName } from "@/lib/teams";
import { displayName } from "@/lib/players";
import PhoneMock, { type PhoneNotification } from "./PhoneMock";
import TensionChart from "./TensionChart";
import Scorecard from "./Scorecard";
import WhyNowSheet from "./WhyNowSheet";
import Recap from "./Recap";
import { BellIcon, PauseIcon, PlayIcon, PowerIcon, RestartIcon } from "./Icons";

const SPEEDS = [1, 10, 50] as const;
type Speed = (typeof SPEEDS)[number];
/** 1x = one delivery per second; 10x / 50x scale from there. */
const msPerBall = (s: Speed) => 1000 / s;

const pingKey = (p: Pick<Ping, "kind" | "ballIdx">) => `${p.kind}-${p.ballIdx}`;

interface Props {
  matchId: string;
  prefs: Prefs;
  onEdit: () => void;
}

export default function LiveDemo({ matchId, prefs, onEdit }: Props) {
  const dm = getDemoMatch(matchId)!;
  const { info } = dm.match;
  const run = useMemo(() => runMatch(dm.match, dm.states, prefs), [dm, prefs]);
  const clock = useMemo(() => clockTimeline(dm.states), [dm]);
  const pings = run.decision.pings;
  const last = dm.states.length - 1;

  const [idx, setIdx] = useState(-1);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<Speed>(10);
  const [compare, setCompare] = useState(false);
  const [view, setView] = useState<"live" | "recap">("live");
  const [openPing, setOpenPing] = useState<Ping | null>(null);
  const [alerts, setAlerts] = useState<Record<string, Alert>>({});

  // Write every ping up front (cache -> Gemini -> template on the server; local template if the request fails).
  useEffect(() => {
    let cancelled = false;
    for (const p of pings) {
      const fallback = () =>
        templateAlert(buildAlertInput(info, dm.states[p.ballIdx], run.tensions[p.ballIdx], p, run.prefs));
      fetch("/api/write-alert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchId, ballIdx: p.ballIdx, kind: p.kind, prefs: run.prefs }),
      })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((d: { alert: Alert }) => d.alert)
        .catch(fallback)
        .then((a) => !cancelled && setAlerts((m) => ({ ...m, [pingKey(p)]: a })));
    }
    return () => {
      cancelled = true;
    };
  }, [pings, matchId, info, dm.states, run.tensions, run.prefs]);

  // Playback
  useEffect(() => {
    if (!playing || view !== "live" || idx >= last) return;
    const h = setTimeout(() => setIdx((i) => Math.min(last, i + 1)), msPerBall(speed));
    return () => clearTimeout(h);
  }, [playing, idx, speed, last, view]);

  const restart = useCallback(() => {
    setIdx(-1);
    setPlaying(true);
    setView("live");
  }, []);

  const s = idx >= 0 ? dm.states[idx] : null;
  const t = idx >= 0 ? run.tensions[idx] : null;
  const timeLabel = idx >= 0 ? clockLabel(clock[idx]) : clockLabel(0);
  const dateLabel = new Date(info.date + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  const visiblePings = pings.filter((p) => p.ballIdx <= idx);
  const latestPing = visiblePings.at(-1);
  const watching = watchingRanges(visiblePings, idx).some(([a, b]) => idx >= a && idx <= b) && latestPing?.kind === "switch-on";

  const switchNotifs: PhoneNotification[] = [...visiblePings].reverse().map((p) => {
    const a = alerts[pingKey(p)];
    return {
      id: pingKey(p),
      app: "Switch On",
      icon: (
        <span className={`grid h-4 w-4 place-items-center rounded-[5px] ${p.kind === "relax" ? "bg-calm" : "bg-accent"} text-accent-ink`}>
          <PowerIcon className="h-2.5 w-2.5" />
        </span>
      ),
      time: `${clockLabel(clock[p.ballIdx])}`,
      title: a?.title ?? "Switch on now",
      body: a?.body ?? "…",
      accent: p.kind === "relax" ? "relax" : "switch",
      onClick: () => setOpenPing(p),
    };
  });

  const visibleNormal = run.normal.filter((n) => n.ballIdx <= idx);
  const normalNotifs: PhoneNotification[] = [...visibleNormal].reverse().map((n, k) => ({
    id: `${n.ballIdx}-${n.kind}-${visibleNormal.length - k}`,
    app: "Score app",
    icon: <BellIcon className="h-3.5 w-3.5 text-hot" />,
    time: clockLabel(clock[n.ballIdx]),
    title: n.kind === "wicket" ? "WICKET!" : n.kind === "result" ? "RESULT" : n.kind === "innings-break" ? "Innings break" : n.kind === "big-over" ? "Big over!" : n.kind === "hundred" ? "HUNDRED!" : "FIFTY!",
    body: n.text.replace(/^(WICKET!|RESULT:|FIFTY for|HUNDRED for)\s*/, ""),
    accent: "plain",
  }));

  const quietFooter = (
    <div className="rounded-2xl bg-black/45 px-3 py-2.5 text-[11px] text-white/80 backdrop-blur-xl">
      <div className="flex items-center gap-2">
        <span className="relative flex h-2 w-2">
          {!watching && idx < last && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60" />}
          <span className={`relative inline-flex h-2 w-2 rounded-full ${watching ? "bg-hot" : "bg-accent"}`} />
        </span>
        <span className="font-medium">
          {idx >= last ? "Match over" : watching ? "You're switched on · enjoy" : "Switch On is watching for you · quiet"}
        </span>
      </div>
      {t && (
        <div className="mt-1.5 flex items-center gap-2">
          <span className="text-white/60">Tension for you</span>
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{
                width: `${run.decision.personal[idx]}%`,
                background: run.decision.personal[idx] >= run.decision.threshold ? "#ff5a4e" : run.decision.personal[idx] >= 40 ? "#ffb547" : "#4d8dff",
              }}
            />
          </div>
          <span className="tabular w-6 text-right font-semibold">{run.decision.personal[idx]}</span>
        </div>
      )}
    </div>
  );

  const ended = idx >= last;
  const watchedSec = watchedSeconds(clock, pings);
  const turning = useMemo(() => turningPoints(dm.states, run.tensions, pings, 3, { personal: run.decision.personal, threshold: run.decision.threshold }),
    [dm.states, run.tensions, pings, run.decision.personal, run.decision.threshold]);

  const prefsSummary = [
    run.prefs.favouriteTeam ? `${shortName(run.prefs.favouriteTeam)} fan` : "Neutral",
    ...run.prefs.favouritePlayers.map(displayName),
    `${run.prefs.sensitivity === "low" ? "rarely" : run.prefs.sensitivity === "high" ? "often" : "sometimes"}`,
    run.prefs.language === "hinglish" ? "Hinglish" : "English",
  ];

  if (view === "recap") {
    return (
      <>
        <Recap
          info={info}
          states={dm.states}
          clock={clock}
          pings={pings}
          alerts={alerts}
          normal={run.normal}
          watchedSec={watchedSec}
          turning={turning}
          onReplay={restart}
          onEdit={onEdit}
          onPing={setOpenPing}
        />
        <WhyNowSheet
          ping={openPing}
          alert={openPing ? alerts[pingKey(openPing)] : undefined}
          threshold={run.decision.threshold}
          clock={openPing ? clockLabel(clock[openPing.ballIdx]) : ""}
          onClose={() => setOpenPing(null)}
        />
      </>
    );
  }

  return (
    <main>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{dm.label}</h1>
          <p className="text-xs text-muted">
            {info.venue} · real Cricsheet ball-by-ball, replayed as live ·{" "}
            <button onClick={onEdit} className="underline decoration-dotted underline-offset-2 hover:text-ink">
              {prefsSummary.join(" · ")}
            </button>
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[auto_1fr] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-6">
        {/* Phones (2nd on mobile, left column on desktop) */}
        <div
          className={`order-2 flex justify-center gap-4 lg:order-none lg:col-start-1 lg:row-span-2 lg:row-start-1 ${
            compare ? "flex-col items-center sm:flex-row sm:items-start" : ""
          }`}
        >
          <PhoneMock
            label="Your phone · Switch On"
            clock={timeLabel}
            date={dateLabel}
            notifications={switchNotifs}
            footer={quietFooter}
            buzzKey={latestPing ? pingKey(latestPing) : undefined}
            maxVisible={2}
          />
          <AnimatePresence>
            {compare && (
              <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}>
                <PhoneMock
                  label="A normal score app"
                  clock={timeLabel}
                  date={dateLabel}
                  notifications={normalNotifs}
                  maxVisible={3}
                  badge={
                    <span className="tabular rounded-full bg-hot px-3 py-0.5 text-xs font-semibold text-white">
                      {visibleNormal.length} alert{visibleNormal.length === 1 ? "" : "s"}
                    </span>
                  }
                  dim
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Controls (first + sticky on mobile, top-right on desktop) */}
        <div className="sticky top-2 z-30 order-1 min-w-0 space-y-3 rounded-2xl bg-bg/85 backdrop-blur-xl lg:static lg:order-none lg:col-start-2 lg:row-start-1 lg:bg-transparent lg:backdrop-blur-none">
          <div className="glass flex flex-wrap items-center gap-3 rounded-2xl p-3">
            <button
              onClick={() => (ended ? restart() : setPlaying((p) => !p))}
              className="grid h-11 w-11 place-items-center rounded-full bg-accent text-accent-ink hover:brightness-110"
              aria-label={ended ? "Replay" : playing ? "Pause" : "Play"}
            >
              {ended ? <RestartIcon /> : playing ? <PauseIcon /> : <PlayIcon />}
            </button>
            <div className="inline-flex rounded-full border border-line bg-bg/60 p-1" role="radiogroup" aria-label="Speed">
              {SPEEDS.map((sp) => (
                <button
                  key={sp}
                  role="radio"
                  aria-checked={speed === sp}
                  onClick={() => setSpeed(sp)}
                  className={`tabular rounded-full px-3 py-1 text-sm ${speed === sp ? "bg-ink text-bg" : "text-muted hover:text-ink"}`}
                >
                  {sp}x
                </button>
              ))}
            </div>
            <button onClick={restart} className="grid h-9 w-9 place-items-center rounded-full border border-line text-muted hover:text-ink" aria-label="Restart">
              <RestartIcon className="h-4 w-4" />
            </button>
            <label className="ml-auto flex cursor-pointer select-none items-center gap-2 text-sm">
              <span className="text-muted">
                Compare<span className="hidden sm:inline"> with a normal score app</span>
                <span className="sm:hidden"> vs normal app</span>
              </span>
              <button
                role="switch"
                aria-checked={compare}
                onClick={() => setCompare((c) => !c)}
                className={`relative h-6 w-11 rounded-full transition ${compare ? "bg-hot" : "bg-white/15"}`}
              >
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${compare ? "left-[22px]" : "left-0.5"}`} />
              </button>
            </label>
          </div>

          {/* Progress / scrubber */}
          <input
            type="range"
            min={-1}
            max={last}
            value={idx}
            onChange={(e) => setIdx(Number(e.target.value))}
            aria-label="Match position"
            className="w-full accent-[#2ef28f]"
          />
        </div>

        {/* Score, chart, recap (3rd on mobile) */}
        <div className="order-3 min-w-0 space-y-4 lg:order-none lg:col-start-2 lg:row-start-2">
          <Scorecard info={info} s={s} t={t} />

          <div className="glass rounded-2xl p-3 sm:p-4">
            <div className="mb-2 flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold">Tension for you</h2>
              <span className="text-xs text-muted">
                {visiblePings.filter((p) => p.kind === "switch-on").length} ping{visiblePings.filter((p) => p.kind === "switch-on").length === 1 ? "" : "s"} · normal app{" "}
                {visibleNormal.length}
              </span>
            </div>
            <TensionChart
              states={dm.states}
              tensions={run.tensions}
              personal={run.decision.personal}
              threshold={run.decision.threshold}
              pings={pings}
              current={idx}
              team1={info.team1}
              team2={info.team2}
              onPing={setOpenPing}
            />
          </div>

          <AnimatePresence>
            {ended && (
              <motion.button
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                onClick={() => {
                  setView("recap");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-accent py-3.5 font-semibold text-accent-ink shadow-[0_10px_40px_-10px_rgb(46_242_143/0.7)]"
              >
                {info.outcomeText} · See your recap →
              </motion.button>
            )}
          </AnimatePresence>
          {!ended && (
            <button
              onClick={() => {
                setIdx(last);
                setView("recap");
              }}
              className="text-xs text-muted underline decoration-dotted underline-offset-2 hover:text-ink"
            >
              Skip to recap
            </button>
          )}
        </div>
      </div>

      <WhyNowSheet
        ping={openPing}
        alert={openPing ? alerts[pingKey(openPing)] : undefined}
        threshold={run.decision.threshold}
        clock={openPing ? clockLabel(clock[openPing.ballIdx]) : ""}
        onClose={() => setOpenPing(null)}
      />
    </main>
  );
}
