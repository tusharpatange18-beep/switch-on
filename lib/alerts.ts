/**
 * Alert helpers shared by the browser and the server:
 *  - buildAlertInput: the compact, factual JSON the AI writer receives
 *  - templateAlert:   deterministic fallback copy (EN / Hinglish) built from the same input
 *  - numbersAreGrounded: guard that every number in an AI alert exists in the input
 *  - alertCacheKey:   key for precomputed alerts
 */
import type { Alert, MatchInfo, MatchState, Ping, Prefs, TensionResult } from "./types";
import { shortName } from "./teams";
import { displayName } from "./players";
import { bowlerFigures } from "./state";

export interface AlertInput {
  kind: Ping["kind"];
  language: Prefs["language"];
  match: string;
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  score: string;
  overs: string;
  target: number | null;
  runsNeeded: number | null;
  ballsLeft: number;
  oversLeft: number;
  requiredRate: number | null;
  batters: { name: string; runs: number; balls: number }[];
  bowler: { name: string; figures: string };
  winChance: Record<string, number>;
  fan: { team: string | null; players: string[] };
  trigger: { type: string; detail: string } | null;
  reasons: string[];
}

export function buildAlertInput(info: MatchInfo, s: MatchState, t: TensionResult, ping: Ping, prefs: Prefs): AlertInput {
  // shown as 1-99%: the model is never certain until the last ball
  const wp1 = Math.min(99, Math.max(1, Math.round(t.winProbTeam1 * 100)));
  return {
    kind: ping.kind,
    language: prefs.language,
    match: `${info.title}, ${shortName(info.team1)} vs ${shortName(info.team2)}`,
    innings: s.innings,
    battingTeam: shortName(s.battingTeam),
    bowlingTeam: shortName(s.bowlingTeam),
    score: `${s.score}/${s.wickets}`,
    overs: s.overs,
    target: s.target,
    runsNeeded: s.runsNeeded,
    ballsLeft: s.ballsLeft,
    oversLeft: Math.ceil(s.ballsLeft / 6),
    requiredRate: s.rrr,
    batters: s.batters.map((b) => ({ name: displayName(b.name), runs: b.runs, balls: b.balls })),
    bowler: { name: displayName(s.bowler.name), figures: bowlerFigures(s.bowler) },
    winChance: { [shortName(info.team1)]: wp1, [shortName(info.team2)]: 100 - wp1 },
    fan: { team: prefs.favouriteTeam ? shortName(prefs.favouriteTeam) : null, players: prefs.favouritePlayers.map(displayName) },
    trigger: ping.trigger ? { type: ping.trigger.type, detail: ping.trigger.detail } : null,
    reasons: ping.reasons.slice(0, 6),
  };
}

const NUM = /\d+(?:\.\d+)?/g;

/** Every number in the alert text must appear somewhere in the input (guards against made-up stats). */
export function numbersAreGrounded(alert: Pick<Alert, "title" | "body" | "whyNow">, input: AlertInput): boolean {
  const allowed = new Set(JSON.stringify(input).match(NUM) ?? []);
  for (const n of [...allowed]) if (n.includes(".")) allowed.add(n.split(".")[0]); // "4.0 overs" may be written "4 overs"
  const used = `${alert.title} ${alert.body} ${alert.whyNow}`.match(NUM) ?? [];
  return used.every((n) => allowed.has(n));
}

/** "MS Dhoni out (run out) for 2 off 8 at 12.4" -> "Dhoni run out! " */
function wicketPhrase(reasons: string[]): string {
  const m = reasons.map((r) => /^(.+?) out \(([^)]+)\)/.exec(r)).find(Boolean);
  if (!m) return "";
  const name = displayName(m[1]);
  return m[2] === "run out" ? `${name} run out! ` : `${name} out, ${m[2]}! `;
}

const ov = (o: string) => o.replace(/\.0$/, "");

function clampWords(s: string, n: number): string {
  const w = s.trim().split(/\s+/);
  return w.length <= n ? s.trim() : w.slice(0, n).join(" ").replace(/[,;:]$/, "") ;
}

/** Deterministic fallback copy, built only from the input. */
export function templateAlert(i: AlertInput): Alert {
  const hi = i.language === "hinglish";
  const bat = i.battingTeam;
  const setBatter = [...i.batters].sort((a, b) => b.runs - a.runs)[0];
  const set = setBatter && setBatter.runs >= 25 ? setBatter : null;
  const chase = i.innings === 2 && i.runsNeeded != null;
  const chasePct = i.winChance[bat];
  const t = i.trigger?.type ?? "TENSION";
  let title: string;
  let body: string;
  let whyNow: string;

  if (i.kind === "relax") {
    const leader = Object.entries(i.winChance).sort((a, b) => b[1] - a[1])[0];
    title = hi ? "Relax karo 😌" : "You can relax 😌";
    body = chase
      ? hi
        ? `${leader[0]} aaram se jeet rahe hain. ${bat} ${i.score}, ${i.runsNeeded} chahiye ${i.ballsLeft} balls mein. Hum chup rahenge.`
        : `${leader[0]} are cruising. ${bat} ${i.score}, need ${i.runsNeeded} off ${i.ballsLeft}. We'll stay quiet.`
      : hi
        ? `${leader[0]} ka match lagbhag pakka. ${bat} ${i.score} after ${ov(i.overs)}. Hum chup rahenge.`
        : `${leader[0]} are in control. ${bat} ${i.score} after ${ov(i.overs)}. We'll stay quiet.`;
    whyNow = hi ? `${leader[0]} ka win chance ${leader[1]}%, match one-sided` : `${leader[0]} win chance ${leader[1]}%, it's one-sided now`;
  } else if (t === "CLOSE_FINISH" || t === "LAST_OVER") {
    title = hi ? "Abhi TV on karo 🔥" : "Switch on now 🔥";
    const setTxt = set ? (hi ? ` ${set.name} ${set.runs} pe set hai.` : ` ${set.name} set on ${set.runs}.`) : "";
    const decide = t === "LAST_OVER" ? (hi ? "Last over mein faisla." : "Last over decides it.") : hi ? `Agle ${i.oversLeft} overs mein faisla.` : `Next ${i.oversLeft} overs decide it.`;
    body = hi ? `${bat} ko ${i.runsNeeded} chahiye ${i.ballsLeft} balls mein.${setTxt} ${decide}` : `${bat} need ${i.runsNeeded} off ${i.ballsLeft}.${setTxt} ${decide}`;
    whyNow = hi ? `${bat} ka win chance ${chasePct}%, ekdum close` : `${bat} win chance ${chasePct}%, could go either way`;
  } else if (t === "FAVOURITE_PLAYER_IN") {
    const who = i.fan.players.find((p) => i.trigger!.detail.includes(p)) ?? i.trigger!.detail.split(" ").slice(-4)[0];
    const bowling = i.trigger!.detail.includes("bowl");
    title = hi ? (bowling ? `${who} bowling pe aaye!` : `${who} batting karne aaye!`) : bowling ? `${who} is on to bowl` : `${who} is walking out`;
    const situ = chase ? (hi ? ` ${i.runsNeeded} chahiye ${i.ballsLeft} balls mein.` : ` ${i.runsNeeded} needed off ${i.ballsLeft}.`) : "";
    body = hi ? `${bat} ${i.score} after ${ov(i.overs)} overs.${situ} Dekhna mat bhoolna!` : `${bat} are ${i.score} after ${ov(i.overs)} overs.${situ} Don't miss this.`;
    whyNow = hi ? `Aapne bola tha ${who} ke liye batana` : `You asked to hear when ${who} ${bowling ? "bowls" : "bats"}`;
  } else if (t === "MILESTONE") {
    const b = i.batters.find((x) => i.trigger!.detail.includes(x.name)) ?? setBatter;
    const mark = b.runs >= 90 ? 100 : 50;
    title = hi ? `${b.name} ${mark} ke kareeb!` : `${b.name} closing in on ${mark}`;
    body = hi ? `${b.name} ${b.runs} pe hai, ${b.balls} balls mein. ${bat} ${i.score} (${ov(i.overs)}).` : `${b.name} is on ${b.runs} off ${b.balls}. ${bat} ${i.score} after ${ov(i.overs)} overs.`;
    whyNow = hi ? `${mark} bas kuch balls door` : `A ${mark === 100 ? "hundred" : "fifty"} is a few balls away`;
  } else if (t === "HAT_TRICK_BALL") {
    title = hi ? "Hat-trick ball aa rahi!" : "Hat-trick ball next!";
    body = hi ? `${i.bowler.name} ke last 2 balls pe wicket. ${bat} ${i.score} after ${ov(i.overs)}.` : `${i.bowler.name} has struck with consecutive deliveries. ${bat} ${i.score} after ${ov(i.overs)}.`;
    whyNow = hi ? "Hat-trick roz nahi hoti" : "You asked for hat-tricks, this is one ball away";
  } else if (t === "COLLAPSE") {
    title = hi ? `${bat} collapse ho rahe!` : `${bat} are collapsing`;
    const situ = chase ? (hi ? ` ${i.runsNeeded} chahiye ${i.ballsLeft} balls mein.` : ` Need ${i.runsNeeded} off ${i.ballsLeft}.`) : "";
    body = hi ? `${bat} ${i.score} after ${ov(i.overs)}, jaldi jaldi wickets gire.${situ}` : `${bat} ${i.score} after ${ov(i.overs)}, wickets falling fast.${situ}`;
    whyNow = hi ? "Jaldi wickets se match palat sakta hai" : "Quick wickets can flip this match";
  } else {
    title = hi ? "Match palat raha hai 👀" : "This one's turning 👀";
    const w = wicketPhrase(i.reasons);
    body = chase
      ? hi
        ? `${w}${bat} ko ${i.runsNeeded} chahiye ${i.ballsLeft} balls mein. Win chance ab ${chasePct}%.`
        : `${w}${bat} need ${i.runsNeeded} off ${i.ballsLeft}. Win chance now ${chasePct}%.`
      : hi
        ? `${w}${bat} ${i.score} after ${ov(i.overs)}. Match tight ho raha hai.`
        : `${w}${bat} ${i.score} after ${ov(i.overs)}. It's getting tight.`;
    const swing = i.reasons.find((r) => r.startsWith("Win chance swung"));
    whyNow = swing ? (hi ? swing.replace("Win chance swung", "Win chance").replace("in the last 6 balls", "6 balls mein badla") : swing) : hi ? "Match ab tight ho gaya hai" : "Tension just crossed your threshold";
  }
  return { title: clampWords(title, 6), body: clampWords(body, 22), whyNow: clampWords(whyNow, 15), source: "template" };
}

/** Stable key for a precomputed alert. */
export function alertCacheKey(matchId: string, ballIdx: number, kind: string, prefs: Prefs): string {
  return [
    matchId,
    ballIdx,
    kind,
    prefs.language,
    prefs.favouriteTeam ?? "-",
    [...prefs.favouritePlayers].sort().join(","),
    [...prefs.modes].sort().join(","),
    prefs.sensitivity,
  ].join("|");
}
