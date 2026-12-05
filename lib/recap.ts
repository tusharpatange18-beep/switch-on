/**
 * Simulated match clock + recap maths.
 * Cricsheet has no timestamps, so the lock-screen clock is SIMULATED: start 19:30 IST,
 * ~38 s per delivery, ~45 s between overs and a 20-minute innings break (≈3.5 h for a full T20).
 */
import type { MatchState, Ping, TensionResult } from "./types";
import { windowStart } from "./tension";

/** A 6-ball win-chance swing at least this big counts as a turning point. */
export const TURNING_POINT_MIN_SWING = 0.15;

export const CLOCK = { START_MIN: 19 * 60 + 30, SEC_PER_BALL: 38, SEC_BETWEEN_OVERS: 45, INNINGS_BREAK_MIN: 20 } as const;

/** Seconds since the first ball, at the end of delivery `i`. */
export function secondsAt(states: MatchState[], i: number): number {
  let sec = 0;
  for (let k = 0; k <= i && k < states.length; k++) {
    sec += CLOCK.SEC_PER_BALL;
    if (states[k].isOverEnd) sec += CLOCK.SEC_BETWEEN_OVERS;
    if (states[k].isInningsEnd && states[k].innings === 1) sec += CLOCK.INNINGS_BREAK_MIN * 60;
  }
  return sec;
}

/** Precomputed seconds for every delivery (O(n)). */
export function clockTimeline(states: MatchState[]): number[] {
  const out: number[] = [];
  let sec = 0;
  for (const s of states) {
    sec += CLOCK.SEC_PER_BALL;
    out.push(sec);
    if (s.isOverEnd) sec += CLOCK.SEC_BETWEEN_OVERS;
    if (s.isInningsEnd && s.innings === 1) sec += CLOCK.INNINGS_BREAK_MIN * 60;
  }
  return out;
}

export function clockLabel(sec: number): string {
  const total = CLOCK.START_MIN + Math.floor(sec / 60);
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")}`;
}

export function durationLabel(sec: number): string {
  const m = Math.round(sec / 60);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}h ${m % 60}m` : `${m} min`;
}

export interface TurningPoint {
  ballIdx: number;
  overs: string;
  innings: 1 | 2;
  /** win-chance swing over the previous 6 deliveries, 0-1 */
  swing: number;
  caught: boolean;
  /**
   * caught: the fan was watching. missed: the fan's tension crossed their threshold and we failed to ping.
   * skipped: Switch On stayed quiet on purpose (below the fan's threshold, or after "you can relax").
   */
  status: "caught" | "missed" | "skipped";
  /** why a skipped swing was skipped: the match was already decided, or it never got tense enough for this fan */
  skipReason?: "decided" | "quiet";
}

/** Delivery ranges the fan was watching: from each switch-on ping until a relax message or the end. */
export function watchingRanges(pings: Ping[], lastIdx: number): [number, number][] {
  const ranges: [number, number][] = [];
  let start: number | null = null;
  for (const p of [...pings].sort((a, b) => a.ballIdx - b.ballIdx)) {
    if (p.kind === "switch-on" && start == null) start = p.ballIdx;
    if (p.kind === "relax" && start != null) {
      ranges.push([start, p.ballIdx]);
      start = null;
    }
  }
  if (start != null) ranges.push([start, lastIdx]);
  return ranges;
}

/** A swing where one team stayed at least this likely to win throughout happened in an already-decided match. */
export const DECIDED_WIN_PROB = 0.8;

/**
 * The N biggest 6-ball win-chance swings, at least 12 deliveries apart.
 * Pass the fan's personal tension and threshold to tell a real miss from a deliberate skip;
 * without them every swing the fan wasn't watching counts as missed.
 */
export function turningPoints(
  states: MatchState[],
  tensions: TensionResult[],
  pings: Ping[],
  n = 3,
  fan?: { personal: number[]; threshold: number },
): TurningPoint[] {
  const wp = tensions.map((t) => t.winProbTeam1);
  const cands = states
    .map((_, i) => ({ i, swing: Math.abs(wp[i] - wp[windowStart(states, i, 6)]) }))
    .filter((c) => c.swing >= TURNING_POINT_MIN_SWING)
    .sort((a, b) => b.swing - a.swing);
  const picked: { i: number; swing: number }[] = [];
  for (const c of cands) {
    if (picked.every((p) => Math.abs(p.i - c.i) >= 12)) picked.push(c);
    if (picked.length === n) break;
  }
  const ranges = watchingRanges(pings, states.length - 1);
  const relaxAt = pings.filter((p) => p.kind === "relax").map((p) => p.ballIdx);
  return picked
    .sort((a, b) => a.i - b.i)
    .map(({ i, swing }) => {
      const caught = ranges.some(([a, b]) => i >= a && i <= b);
      const base = { ballIdx: i, overs: states[i].overs, innings: states[i].innings, swing, caught };
      if (caught) return { ...base, status: "caught" as const };
      if (!fan) return { ...base, status: "missed" as const };
      const from = windowStart(states, i, 6);
      const peak = Math.max(...fan.personal.slice(from, i + 1));
      if (peak >= fan.threshold) return { ...base, status: "missed" as const };
      // decided = the same team was a clear favourite at both ends of the swing (a last-ball finish is not)
      const [a, b] = [wp[from], wp[i]];
      const oneSided = Math.min(a, b) >= DECIDED_WIN_PROB || Math.max(a, b) <= 1 - DECIDED_WIN_PROB;
      const decided = relaxAt.some((r) => r <= i) || oneSided;
      return { ...base, status: "skipped" as const, skipReason: decided ? ("decided" as const) : ("quiet" as const) };
    });
}

export function watchedSeconds(clock: number[], pings: Ping[]): number {
  return watchingRanges(pings, clock.length - 1).reduce((s, [a, b]) => s + (clock[b] - (a > 0 ? clock[a - 1] : 0)), 0);
}
