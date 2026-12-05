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
  wicketsInLast18Balls: number;
  batters: { name: string; runs: number; balls: number }[];
  bowler: { name: string; figures: string };
  winChance: Record<string, number>;
  /** The fan's side: write the ping from this team's point of view. All null for a neutral fan. */
  fan: {
    team: string | null;
    /** "batting" = the fan's team is batting now (chasing in the 2nd innings); "bowling" = defending */
    side: "batting" | "bowling" | null;
    winChance: number | null;
    players: string[];
  };
  trigger: { type: string; detail: string } | null;
  reasons: string[];
  /** The match situation already written from the fan's side, in the fan's language. The AI must use it. */
  situationLine: string;
  /** The single biggest thing that just happened or is at stake right now; the title must be about this. */
  keyMoment: string;
}

export function buildAlertInput(info: MatchInfo, s: MatchState, t: TensionResult, ping: Ping, prefs: Prefs): AlertInput {
  // shown as 1-99%: the model is never certain until the last ball
  const wp1 = Math.min(99, Math.max(1, Math.round(t.winProbTeam1 * 100)));
  const winChance = { [shortName(info.team1)]: wp1, [shortName(info.team2)]: 100 - wp1 };
  const fanTeam = prefs.favouriteTeam && info.teams.includes(prefs.favouriteTeam) ? prefs.favouriteTeam : null;
  const side = fanTeam == null ? null : fanTeam === s.battingTeam ? "batting" : "bowling";
  const input: AlertInput = {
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
    wicketsInLast18Balls: s.wicketsLast18,
    batters: s.batters.map((b) => ({ name: displayName(b.name), runs: b.runs, balls: b.balls })),
    bowler: { name: displayName(s.bowler.name), figures: bowlerFigures(s.bowler) },
    winChance,
    fan: {
      team: fanTeam ? shortName(fanTeam) : null,
      side,
      winChance: fanTeam ? winChance[shortName(fanTeam)] : null,
      players: prefs.favouritePlayers.map(displayName),
    },
    trigger: ping.trigger ? { type: ping.trigger.type, detail: ping.trigger.detail } : null,
    reasons: ping.reasons.slice(0, 6),
    situationLine: "",
    keyMoment: "",
  };
  input.situationLine = situation(input, prefs.language === "hinglish");
  input.keyMoment = keyMoment(s, ping, input);
  return input;
}

/**
 * What the title should be about: a player trigger the fan asked for ("MS Dhoni walks out to bat")
 * first; then a dismissal on this very ball; then any other trigger; then a dismissal in the last few
 * balls that the engine lists among its reasons; then the engine's top reason.
 */
function keyMoment(s: MatchState, ping: Ping, i: AlertInput): string {
  if (ping.kind === "relax") return "the match is decided";
  const out = (name: string, kind: string) => (kind === "run out" ? `${displayName(name)} run out` : `${displayName(name)} out, ${kind}`);
  if (ping.trigger?.player) return ping.trigger.detail;
  const wk = s.lastBall.wickets[0];
  if (wk) return out(wk.playerOut, wk.kind);
  if (ping.trigger) return ping.trigger.detail;
  const recent = ping.reasons.map((r) => /^(.+?) out \(([^)]+)\)/.exec(r)).find(Boolean);
  if (recent) return out(recent[1], recent[2]);
  return i.reasons[0] ?? i.situationLine;
}

/** Players must be named in full ("Jasprit Bumrah", never just "Bumrah"). Used to reject AI copy. */
export function usesFullNames(alert: Pick<Alert, "title" | "body" | "whyNow">, input: AlertInput): boolean {
  const names = [...input.batters.map((b) => b.name), input.bowler.name, ...input.fan.players].filter((n) => n.includes(" "));
  let text = `${alert.title} ${alert.body} ${alert.whyNow}`;
  for (const n of names) text = text.split(n).join(" ");
  return names.every((n) => !new RegExp(`\\b${n.split(" ").at(-1)}\\b`, "i").test(text));
}

type Copy = Pick<Alert, "title" | "body" | "whyNow">;

/** Calls to action, grouped so "Turn on the TV" and "TV on karo" count as the same one. */
const CTA_FAMILIES: Record<string, RegExp> = {
  tv: /\b(turn|get|put|switch)\s+(on\s+)?(the\s+|your\s+)?tv\b|\btv\s+on\b|\btv\s+(chalu|laga)/i,
  switchOn: /\bswitch(ing)?\s+on\b/i,
  dontMiss: /\bdon'?t\s+miss\b|\bmat\s+bhool|\bmiss\s+mat\b/i,
  watch: /\bwatch\s+(now|this|it|live)\b|\bdekh\s*(o|lo|na)\b|\bdekhna\b/i,
  comeBack: /\bcome\s+back\b|\bwapas\s+aa/i,
};

export function ctaFamilies(c: Copy): string[] {
  const text = `${c.title} ${c.body}`;
  return Object.entries(CTA_FAMILIES)
    .filter(([, re]) => re.test(text))
    .map(([k]) => k);
}

/** Words a finished title can't end on ("Shane Watson is hitting", "Bumrah comes on to"). */
const DANGLING = new Set(
  "a an the to of and or but with for at by from is are was were has have had will just very so than as into ke ki ka ko aur se par".split(" "),
);

const titleWords = (t: string) => t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));

/** Player names this alert may talk about, full display names. */
function namesIn(input: AlertInput): string[] {
  const out = new Set([...input.batters.map((b) => b.name), input.bowler.name, ...input.fan.players]);
  const m = /^(.+?) (run out|out,)/.exec(input.keyMoment);
  if (m) out.add(m[1]);
  return [...out].filter((n) => n.includes(" "));
}

/** Names mentioned in a piece of text, by full name or surname. */
function mentioned(text: string, names: string[]): string[] {
  return names.filter((n) => text.includes(n) || new RegExp(`\\b${n.split(" ").at(-1)}\\b`, "i").test(text));
}

/**
 * Editorial checks on AI copy, on top of the zod word limits and the grounding check:
 *  - the title is a complete 3-6 word phrase, not a cut-off sentence;
 *  - title and body are about the same moment (a player in the title is in the body too, and a
 *    dismissal on this ball isn't headlined by some other player);
 *  - no call to action an earlier ping in this match already used.
 * Returns the problems found; empty means the copy is fine.
 */
export function copyProblems(c: Copy, input: AlertInput, earlier: Copy[] = []): string[] {
  const problems: string[] = [];
  const words = titleWords(c.title);
  if (words.length < 3 || words.length > 6) problems.push(`title has ${words.length} words`);
  const last = (words.at(-1) ?? "").toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");
  // "...is hitting" with nothing after it reads as a sentence that got cut off ("DC are collapsing" is fine)
  const needsObject = /\b(is|are|was)\s+(hitting|smashing|taking|chasing|facing|making|getting|playing|scoring|reaching|eyeing|needing|giving|bowling to)$/i;
  if (DANGLING.has(last) || needsObject.test(c.title.trim())) problems.push(`title looks cut off: "${c.title}"`);

  const names = namesIn(input);
  const inTitle = mentioned(c.title, names);
  const inBody = mentioned(c.body, names);
  // a body with no player in it just adds the numbers; a body about someone else is a different story
  if (inTitle.length && inBody.length && !inTitle.some((n) => inBody.includes(n))) {
    problems.push(`title is about ${inTitle.join(", ")} but the body is about ${inBody.join(", ")}`);
  }
  const out = /^(.+?) (run out|out,)/.exec(input.keyMoment)?.[1];
  if (out && inTitle.length && !inTitle.includes(out)) problems.push(`${out} was just dismissed but the title is about ${inTitle.join(", ")}`);

  if (input.kind === "switch-on") {
    const used = new Set(earlier.flatMap(ctaFamilies));
    const repeats = ctaFamilies(c).filter((f) => used.has(f));
    if (repeats.length) problems.push(`repeats an earlier call to action (${repeats.join(", ")})`);
  }
  return problems;
}

/**
 * A fan whose team is defending must never read the chase from the other side ("CSK need 25" /
 * "CSK ko 25 chahiye") in a switch-on ping. Used to reject AI copy that ignores the fan's side.
 */
export function writtenFromFansSide(alert: Pick<Alert, "title" | "body" | "whyNow">, input: AlertInput): boolean {
  if (input.kind !== "switch-on" || input.fan.side !== "bowling" || input.runsNeeded == null) return true;
  const other = new RegExp(`\\b${input.battingTeam}\\s+(need|needs|ko\\s+\\d+|ko\\s+bas)\\b`, "i");
  return !other.test(`${alert.title} ${alert.body} ${alert.whyNow}`);
}

const NUM = /\d+(?:\.\d+)?/g;

/** Every number in the alert text must appear somewhere in the input (guards against made-up stats). */
export function numbersAreGrounded(alert: Pick<Alert, "title" | "body" | "whyNow">, input: AlertInput): boolean {
  const allowed = new Set(JSON.stringify(input).match(NUM) ?? []);
  for (const n of [...allowed]) if (n.includes(".")) allowed.add(n.split(".")[0]); // "4.0 overs" may be written "4 overs"
  const used = `${alert.title} ${alert.body} ${alert.whyNow}`.match(NUM) ?? [];
  return used.every((n) => allowed.has(n));
}

/** "MS Dhoni out (run out) for 2 off 8 at 12.4" -> "MS Dhoni run out! " */
function wicketPhrase(reasons: string[]): string {
  const m = reasons.map((r) => /^(.+?) out \(([^)]+)\)/.exec(r)).find(Boolean);
  if (!m) return "";
  const name = displayName(m[1]);
  return m[2] === "run out" ? `${name} run out! ` : `${name} out, ${m[2]}! `;
}

const ov = (o: string) => o.replace(/\.0$/, "");

function clampWords(s: string, n: number): string {
  const w = s.trim().split(/\s+/);
  return w.length <= n ? s.trim() : w.slice(0, n).join(" ").replace(/[,;:]$/, "");
}

/**
 * The match situation in one sentence, from the fan's side:
 *   chasing fan / neutral: "MI need 9 off 6."            / "MI ko 9 chahiye 6 balls mein."
 *   defending fan:         "MI must defend 9 off the last 6." / "MI ko bas 9 runs bachane hain 6 balls mein."
 */
function situation(i: AlertInput, hi: boolean, opts: { plainChase?: boolean } = {}): string {
  const bat = i.battingTeam;
  const fan = i.fan.team;
  const chase = i.innings === 2 && i.runsNeeded != null;
  if (chase) {
    if (fan && i.fan.side === "bowling" && !opts.plainChase) {
      return hi ? `${fan} ko bas ${i.runsNeeded} runs bachane hain ${i.ballsLeft} balls mein.` : `${fan} must defend ${i.runsNeeded} off the last ${i.ballsLeft}.`;
    }
    return hi ? `${bat} ko ${i.runsNeeded} chahiye ${i.ballsLeft} balls mein.` : `${bat} need ${i.runsNeeded} off ${i.ballsLeft}.`;
  }
  if (fan && i.fan.side === "bowling") {
    return hi ? `${fan} ne ${bat} ko ${i.score} pe roka, ${ov(i.overs)} overs mein.` : `${fan} have ${bat} at ${i.score} after ${ov(i.overs)} overs.`;
  }
  return hi ? `${bat} ${i.score} after ${ov(i.overs)} overs.` : `${bat} are ${i.score} after ${ov(i.overs)} overs.`;
}

/** Deterministic fallback copy, built only from the input. */
export function templateAlert(i: AlertInput): Alert {
  const hi = i.language === "hinglish";
  const bat = i.battingTeam;
  const fan = i.fan.team;
  const setBatter = [...i.batters].sort((a, b) => b.runs - a.runs)[0];
  const set = setBatter && setBatter.runs >= 25 ? setBatter : null;
  const chase = i.innings === 2 && i.runsNeeded != null;
  // whose win chance we quote: the fan's team, or (neutral) the chasing team
  const wcTeam = fan ?? (chase ? bat : Object.entries(i.winChance).sort((a, b) => b[1] - a[1])[0][0]);
  const wc = i.winChance[wcTeam];
  const t = i.trigger?.type ?? "TENSION";
  const situ = situation(i, hi);
  let title: string;
  let body: string;
  let whyNow: string;

  if (i.kind === "relax") {
    const plain = situation(i, hi, { plainChase: true });
    title = hi ? "Relax karo 😌" : "You can relax 😌";
    if (fan) {
      const winning = wc >= 50;
      const opener = winning ? (hi ? `${fan} ka match pakka.` : `${fan} have this.`) : hi ? `Aaj ${fan} ka din nahi.` : `Not ${fan}'s night.`;
      body = `${opener} ${plain} ${hi ? "Hum chup rahenge." : "We'll stay quiet."}`;
      whyNow = hi ? `${fan} ka win chance ${wc}%, match one-sided` : `${fan} win chance ${wc}%, it's one-sided now`;
    } else {
      const leader = Object.entries(i.winChance).sort((a, b) => b[1] - a[1])[0];
      body = chase
        ? hi
          ? `${leader[0]} aaram se jeet rahe hain. ${bat} ${i.score}, ${i.runsNeeded} chahiye ${i.ballsLeft} balls mein. Hum chup rahenge.`
          : `${leader[0]} are cruising. ${bat} ${i.score}, need ${i.runsNeeded} off ${i.ballsLeft}. We'll stay quiet.`
        : hi
          ? `${leader[0]} ka match lagbhag pakka. ${bat} ${i.score} after ${ov(i.overs)}. Hum chup rahenge.`
          : `${leader[0]} are in control. ${bat} ${i.score} after ${ov(i.overs)}. We'll stay quiet.`;
      whyNow = hi ? `${leader[0]} ka win chance ${leader[1]}%, match one-sided` : `${leader[0]} win chance ${leader[1]}%, it's one-sided now`;
    }
  } else if (t === "CLOSE_FINISH" || t === "LAST_OVER") {
    title = hi ? "Abhi TV on karo 🔥" : "Switch on now 🔥";
    const setTxt = set ? (hi ? ` ${set.name} ${set.runs} pe set hai.` : ` ${set.name} set on ${set.runs}.`) : "";
    const decide = t === "LAST_OVER" ? (hi ? "Last over mein faisla." : "Last over decides it.") : hi ? `Agle ${i.oversLeft} overs mein faisla.` : `Next ${i.oversLeft} overs decide it.`;
    body = `${situ}${setTxt} ${decide}`;
    whyNow = hi ? `${wcTeam} ka win chance ${wc}%, ekdum close` : `${wcTeam} win chance ${wc}%, could go either way`;
  } else if (t === "FAVOURITE_PLAYER_IN") {
    const who = i.fan.players.find((p) => i.trigger!.detail.includes(p)) ?? i.trigger!.detail.replace(/ (walks out to bat|comes on to bowl)$/, "");
    const bowling = i.trigger!.detail.includes("comes on to bowl");
    title = hi ? (bowling ? `${who} bowling pe aaye!` : `${who} batting karne aaye!`) : bowling ? `${who} is on to bowl` : `${who} is walking out`;
    const score = chase ? (hi ? `${bat} ${i.score} (${ov(i.overs)}). ` : `${bat} ${i.score} after ${ov(i.overs)} overs. `) : "";
    body = `${score}${situ} ${hi ? "Dekhna mat bhoolna!" : "Don't miss this."}`;
    whyNow = hi ? `Aapne bola tha ${who} ke liye batana` : `You asked to hear when ${who} ${bowling ? "bowls" : "bats"}`;
  } else if (t === "MILESTONE") {
    const b = i.batters.find((x) => i.trigger!.detail.includes(x.name)) ?? setBatter;
    const mark = b.runs >= 90 ? 100 : 50;
    title = hi ? `${b.name} ${mark} ke kareeb!` : `${b.name} closing in on ${mark}`;
    body = hi ? `${b.name} ${b.runs} pe hai, ${b.balls} balls mein. ${situ}` : `${b.name} is on ${b.runs} off ${b.balls}. ${situ}`;
    whyNow = hi ? `${mark} bas kuch balls door` : `A ${mark === 100 ? "hundred" : "fifty"} is a few balls away`;
  } else if (t === "HAT_TRICK_BALL") {
    title = hi ? "Hat-trick ball aa rahi!" : "Hat-trick ball next!";
    body = hi ? `${i.bowler.name} ke last 2 balls pe wicket. ${situ}` : `${i.bowler.name} has struck with consecutive deliveries. ${situ}`;
    whyNow = hi ? "Hat-trick roz nahi hoti" : "You asked for hat-tricks, this is one ball away";
  } else if (t === "COLLAPSE") {
    const n = i.wicketsInLast18Balls;
    const chaseTxt = chase ? ` ${situation(i, hi, { plainChase: i.fan.side !== "bowling" })}` : "";
    if (fan && i.fan.side === "batting") {
      // my team is collapsing
      title = hi ? `${fan} mushkil mein!` : `${fan} are in trouble`;
      body = hi ? `${fan} ke ${n} wicket 18 balls mein gire. Score ${i.score} (${ov(i.overs)}).${chaseTxt}` : `${fan} lost ${n} wickets in 18 balls, ${i.score} after ${ov(i.overs)}.${chaseTxt}`;
      whyNow = hi ? "Abhi bhi bacha sakte hain, dekho" : "Your team needs a rescue act now";
    } else if (fan) {
      // the other side is collapsing: good news for my team
      title = hi ? `${fan} ka dhamaal!` : `${fan} are on a roll`;
      body = hi ? `${bat} ke ${n} wicket 18 balls mein gire. ${bat} ${i.score} (${ov(i.overs)}).${chaseTxt}` : `${bat} lost ${n} wickets in 18 balls, ${i.score} after ${ov(i.overs)}.${chaseTxt}`;
      whyNow = hi ? `${fan} ka win chance ab ${wc}%` : `${fan} win chance now ${wc}%`;
    } else {
      title = hi ? `${bat} collapse ho rahe!` : `${bat} are collapsing`;
      body = hi ? `${bat} ${i.score} after ${ov(i.overs)}, jaldi jaldi wickets gire.${chaseTxt}` : `${bat} ${i.score} after ${ov(i.overs)}, wickets falling fast.${chaseTxt}`;
      whyNow = hi ? "Jaldi wickets se match palat sakta hai" : "Quick wickets can flip this match";
    }
  } else {
    const trouble = fan != null && wc < 40;
    const wk = wicketPhrase(i.reasons).trim();
    // a fresh dismissal is the headline ("MS Dhoni run out!"); otherwise say why it's tense
    title = wk ? wk : trouble ? (hi ? `${fan} mushkil mein 😬` : `${fan} in trouble 😬`) : hi ? "Match palat raha hai 👀" : "This one's turning 👀";
    body = chase
      ? hi
        ? `${situ} ${wcTeam} ka win chance ab ${wc}%.`
        : `${situ} ${wcTeam} win chance now ${wc}%.`
      : hi
        ? `${situ} Match tight ho raha hai.`
        : `${situ} It's getting tight.`;
    const swing = i.reasons.find((r) => r.startsWith("Win chance swung"));
    whyNow = swing
      ? hi
        ? swing.replace("Win chance swung", "Win chance").replace("in the last 6 balls", "6 balls mein badla")
        : swing
      : hi
        ? "Match ab tight ho gaya hai"
        : "Tension just crossed your threshold";
  }
  return { title: clampWords(title, 6), body: clampWords(body, 22), whyNow: clampWords(whyNow, 15), source: "template" };
}

/** Stable key for a precomputed alert. Bump the version when the alert input or wording rules change. */
export const ALERT_CACHE_VERSION = "v3";

export function alertCacheKey(matchId: string, ballIdx: number, kind: string, prefs: Prefs): string {
  return [
    ALERT_CACHE_VERSION,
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
