/**
 * Decider: turns the tension timeline into a handful of personal pings.
 * Pure and deterministic, so the same match + prefs always gives the same pings.
 */
import type { MatchState, Mode, NormalAlert, Ping, Prefs, TensionResult, Trigger, TriggerType } from "./types";
import { shortName } from "./teams";
import { displayName as dn } from "./players";

export const THRESHOLD: Record<Prefs["sensitivity"], number> = { low: 72, medium: 62, high: 52 };
export const COOLDOWN_BALLS = 12;
export const MAX_PINGS = 4;
/** pings driven only by the tension score (no trigger the fan asked for) */
export const MAX_TENSION_PINGS = 2;
/** "Match is dead": closeness below this for RELAX_AFTER consecutive deliveries after a ping. */
export const DEAD_CLOSENESS = 0.15;
export const RELAX_AFTER = 6;

/** Match-situation triggers that may headline a tension-driven ping even if the fan didn't ask for them. */
const SITUATION: ReadonlySet<TriggerType> = new Set<TriggerType>(["LAST_OVER", "CLOSE_FINISH", "HAT_TRICK_BALL", "COLLAPSE"]);

export const PRIORITY: Record<TriggerType | "TENSION", number> = {
  LAST_OVER: 6,
  CLOSE_FINISH: 5,
  HAT_TRICK_BALL: 5,
  COLLAPSE: 3,
  FAVOURITE_PLAYER_IN: 3,
  MILESTONE: 2,
  TENSION: 1,
};

/** Does this trigger match something the fan asked for? */
export function isWanted(t: Trigger, s: MatchState, prefs: Prefs): boolean {
  const has = (m: Mode) => prefs.modes.includes(m);
  switch (t.type) {
    case "CLOSE_FINISH":
    case "LAST_OVER":
      // a tight finish is always "trouble" territory for a fan whose team is playing
      return (
        has("close-finish") ||
        (has("team-in-trouble") && (prefs.favouriteTeam === s.battingTeam || prefs.favouriteTeam === s.bowlingTeam))
      );
    case "MILESTONE":
      // a fan who picked players only hears about THEIR players' milestones;
      // a fan with no players and "50s & 100s" on hears about anyone's
      if (prefs.favouritePlayers.length > 0) {
        return !!t.player && prefs.favouritePlayers.includes(t.player) && (has("milestones") || has("player-moments"));
      }
      return has("milestones");
    case "HAT_TRICK_BALL":
      return has("hat-trick");
    case "COLLAPSE":
      return has("collapse") || (has("team-in-trouble") && prefs.favouriteTeam === s.battingTeam);
    case "FAVOURITE_PLAYER_IN":
      return !!t.player && prefs.favouritePlayers.includes(t.player);
  }
}

/** Probability that the fan's team wins, or null if they have no team in this match. */
export function favouriteWinProb(s: MatchState, wpTeam1: number, team1: string, prefs: Prefs): number | null {
  if (!prefs.favouriteTeam) return null;
  if (prefs.favouriteTeam === team1) return wpTeam1;
  if (prefs.favouriteTeam === s.battingTeam || prefs.favouriteTeam === s.bowlingTeam) return 1 - wpTeam1;
  return null;
}

/**
 * Relevance multiplier (0.8-1.5):
 *  - 0.8 base if the fan asked only for specific moments (no close-finish / team-in-trouble mode)
 *  - +0.25 when their team is in trouble (win chance 8-45%) and they asked for that
 *  - +0.05 just for their team being involved
 *  - +0.10 per trigger that matches what they asked for
 */
export function relevance(s: MatchState, t: TensionResult, prefs: Prefs, team1: string): number {
  const generalInterest = prefs.modes.includes("close-finish") || prefs.modes.includes("team-in-trouble");
  let r = generalInterest ? 1 : 0.8;
  const fav = favouriteWinProb(s, t.winProbTeam1, team1, prefs);
  if (fav != null) {
    r += 0.05;
    if (prefs.modes.includes("team-in-trouble") && fav > 0.08 && fav < 0.45) r += 0.25;
  }
  for (const tr of t.triggers) if (isWanted(tr, s, prefs)) r += 0.1;
  return Math.min(1.5, r);
}

function triggerKey(t: Trigger, s: MatchState): string {
  switch (t.type) {
    case "MILESTONE":
      return `MILESTONE|${t.player}|${t.detail.includes(" on 9") ? 100 : 50}`;
    case "COLLAPSE":
      return `COLLAPSE|${s.innings}`;
    case "FAVOURITE_PLAYER_IN":
      return `FAV|${t.detail}`;
    case "HAT_TRICK_BALL":
      return `HAT|${t.player}|${s.innings}`;
    default:
      return t.type;
  }
}

export interface DecisionResult {
  pings: Ping[];
  personal: number[];
  threshold: number;
}

export function decide(states: MatchState[], tensions: TensionResult[], prefs: Prefs, team1: string): DecisionResult {
  const threshold = THRESHOLD[prefs.sensitivity];
  const personal = states.map((s, i) => Math.round(Math.min(100, tensions[i].score * relevance(s, tensions[i], prefs, team1))));
  const pings: Ping[] = [];
  const used = new Set<string>();
  let last: { idx: number; priority: number } | null = null;
  let switchOns = 0;
  let tensionPings = 0;
  let relaxSent = false;
  let deadRun = 0;

  for (let i = 0; i < states.length; i++) {
    const s = states[i];
    const t = tensions[i];
    if (s.isMatchEnd) break;

    // candidate triggers: wanted and not already pinged for
    const fresh = t.triggers.filter((tr) => !used.has(triggerKey(tr, s)));
    const wanted = fresh.filter((tr) => isWanted(tr, s, prefs)).sort((a, b) => PRIORITY[b.type] - PRIORITY[a.type]);

    const rising = i > 0 && personal[i] > personal[i - 1];
    const overThreshold = personal[i] >= threshold && rising && tensionPings < MAX_TENSION_PINGS;
    // wanted triggers fire directly; otherwise the personal score must cross the threshold while rising
    // a tension-driven ping is never "about" a player the fan didn't pick (no "Watson nearing 50" for an MI fan)
    const situational = fresh.filter((tr) => SITUATION.has(tr.type)).sort((a, b) => PRIORITY[b.type] - PRIORITY[a.type]);
    const top: Trigger | null = wanted[0] ?? (overThreshold ? (situational[0] ?? null) : null);
    const shouldPing = wanted.length > 0 || overThreshold;
    const priority = top ? PRIORITY[top.type] : PRIORITY.TENSION;
    const cooled = !last || s.ballIdx - last.idx >= COOLDOWN_BALLS || priority > last.priority;

    if (shouldPing && cooled && switchOns < MAX_PINGS) {
      pings.push({
        kind: "switch-on",
        ballIdx: s.ballIdx,
        overs: s.overs,
        innings: s.innings,
        personalScore: personal[i],
        tension: t.score,
        trigger: top,
        triggers: t.triggers,
        reasons: t.reasons,
      });
      switchOns++;
      if (wanted.length === 0) tensionPings++;
      last = { idx: s.ballIdx, priority };
      for (const tr of wanted.length ? wanted : top ? [top] : []) used.add(triggerKey(tr, s));
      deadRun = 0;
      continue;
    }

    // "You can relax": once, after a ping, if the match goes dead.
    if (switchOns > 0 && !relaxSent) {
      deadRun = t.closeness < DEAD_CLOSENESS ? deadRun + 1 : 0;
      if (deadRun >= RELAX_AFTER) {
        pings.push({
          kind: "relax",
          ballIdx: s.ballIdx,
          overs: s.overs,
          innings: s.innings,
          personalScore: personal[i],
          tension: t.score,
          trigger: null,
          triggers: t.triggers,
          reasons: t.reasons,
        });
        relaxSent = true;
      }
    }
  }
  return { pings, personal, threshold };
}

/** What a typical score app would push: every wicket, every 50/100, every 15+ over, innings break, result. */
export function normalAppAlerts(states: MatchState[], outcomeText: string): NormalAlert[] {
  const out: NormalAlert[] = [];
  let overRuns = 0;
  for (const s of states) {
    const b = s.lastBall;
    const bat = shortName(s.battingTeam);
    const base = { ballIdx: s.ballIdx, overs: s.overs, innings: s.innings };
    overRuns += b.runsTotal;
    for (const w of b.wickets) {
      out.push({ ...base, kind: "wicket", text: `WICKET! ${dn(w.playerOut)} ${w.kind}. ${bat} ${s.score}/${s.wickets} (${s.overs})` });
    }
    // milestone: the striker crossed 50 or 100 on this ball
    const striker = [...s.batters, ...s.dismissed].find((x) => x.name === b.batter);
    if (striker && b.runsBatter > 0) {
      const before = striker.runs - b.runsBatter;
      if (before < 50 && striker.runs >= 50) out.push({ ...base, kind: "fifty", text: `FIFTY for ${dn(b.batter)}! ${striker.runs} off ${striker.balls}` });
      if (before < 100 && striker.runs >= 100) out.push({ ...base, kind: "hundred", text: `HUNDRED for ${dn(b.batter)}! ${striker.runs} off ${striker.balls}` });
    }
    if (s.isOverEnd) {
      if (overRuns >= 15 && !s.isMatchEnd) out.push({ ...base, kind: "big-over", text: `${overRuns} runs off the over! ${bat} ${s.score}/${s.wickets} (${s.overs})` });
      overRuns = 0;
    }
    if (s.isInningsEnd && s.innings === 1) {
      out.push({ ...base, kind: "innings-break", text: `Innings break: ${bat} ${s.score}/${s.wickets}. Target ${s.score + 1}` });
    }
    if (s.isMatchEnd) out.push({ ...base, kind: "result", text: `RESULT: ${outcomeText}` });
  }
  return out;
}
