/**
 * Tension Engine: deterministic, explainable, pure functions.
 *
 * Everything here is hand-tuned (no training data) and documented so a reviewer can follow
 * exactly why a number came out the way it did.
 */
import type { MatchState, TensionResult, Trigger, TriggerType } from "./types";
import { shortName } from "./teams";
import { displayName as dn } from "./players";

const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const logistic = (z: number) => 1 / (1 + Math.exp(-z));

/* ------------------------------------------------------------------------------------------ */
/* Win probability                                                                            */
/* ------------------------------------------------------------------------------------------ */

/**
 * Hand-tuned coefficients.
 *
 * EXPECTED SCORING RATE for the balls that remain:
 *   rpo = RPO_BASE + RPO_DEATH_BONUS * progress           (progress = share of innings used, 0..1)
 *   → 8.2 an over with the whole innings ahead, rising to 9.6 at the death, because teams with
 *     wickets in hand accelerate late. Calibrated so ~165 is "par" for a full 20 overs.
 *
 * WICKET RESOURCE: a team scores at the full rate only if it has enough wickets for the balls left.
 *   "comfortable" wickets = ballsLeft / BALLS_PER_SPARE_WICKET (one wicket every 2 overs).
 *   factor = WR_FLOOR + (1 - WR_FLOOR) * min(1, wicketsInHand / comfortable)
 *   plus a tail penalty when only the last 1-2 wickets remain (tail-enders score slower).
 *
 * UNCERTAINTY: runs off one T20 ball have a standard deviation of roughly 1.5-2.5, so the spread of
 *   runs over b balls is SD_PER_SQRT_BALL * sqrt(b). The logistic with slope LOGIT_SLOPE (≈1.7)
 *   approximates a normal CDF: P(win) = logistic(1.7 * margin / sd).
 *
 * FIRST INNINGS: projected total = score + expected runs for the rest of the innings, compared with
 *   PAR (165). The spread adds FIRST_INNINGS_EXTRA_SD for the unknown second innings, so it stays a
 *   *soft* probability and lines up with the chase model at the innings break.
 */
export const COEF = {
  RPO_BASE: 8.2,
  RPO_DEATH_BONUS: 1.4,
  BALLS_PER_SPARE_WICKET: 12,
  WR_FLOOR: 0.55,
  TAIL_PENALTY_2: 0.85,
  TAIL_PENALTY_1: 0.75,
  SD_PER_SQRT_BALL: 2.2,
  LOGIT_SLOPE: 1.7,
  PAR: 165,
  FIRST_INNINGS_EXTRA_SD: 24,
} as const;

/** Expected runs from the remaining balls. */
export function expectedRuns(ballsLeft: number, wicketsInHand: number, ballsPerInnings = 120): number {
  if (ballsLeft <= 0 || wicketsInHand <= 0) return 0;
  const progress = 1 - ballsLeft / ballsPerInnings;
  const rpo = COEF.RPO_BASE + COEF.RPO_DEATH_BONUS * progress;
  const comfortable = Math.max(1, ballsLeft / COEF.BALLS_PER_SPARE_WICKET);
  let factor = COEF.WR_FLOOR + (1 - COEF.WR_FLOOR) * Math.min(1, wicketsInHand / comfortable);
  if (wicketsInHand === 2) factor *= COEF.TAIL_PENALTY_2;
  if (wicketsInHand === 1) factor *= COEF.TAIL_PENALTY_1;
  return (ballsLeft / 6) * rpo * factor;
}

/** P(chasing team wins) given runs needed, balls left and wickets in hand. */
export function chaseWinProb(runsNeeded: number, ballsLeft: number, wicketsInHand: number, ballsPerInnings = 120): number {
  if (runsNeeded <= 0) return 1;
  if (ballsLeft <= 0 || wicketsInHand <= 0) return 0;
  const margin = expectedRuns(ballsLeft, wicketsInHand, ballsPerInnings) - runsNeeded;
  const sd = COEF.SD_PER_SQRT_BALL * Math.sqrt(ballsLeft);
  return clamp(logistic((COEF.LOGIT_SLOPE * margin) / sd), 0.005, 0.995);
}

/** Soft P(batting-first team wins) during the first innings. */
export function firstInningsWinProb(score: number, wickets: number, legalBalls: number, ballsPerInnings = 120): number {
  const ballsLeft = ballsPerInnings - legalBalls;
  const projected = score + expectedRuns(ballsLeft, 10 - wickets, ballsPerInnings);
  const sd = Math.sqrt((COEF.SD_PER_SQRT_BALL ** 2) * ballsLeft + COEF.FIRST_INNINGS_EXTRA_SD ** 2);
  return clamp(logistic((COEF.LOGIT_SLOPE * (projected - COEF.PAR)) / sd), 0.01, 0.99);
}

/** Probability that the team batting first wins, from a state. */
export function winProbTeam1(s: MatchState, ballsPerInnings = 120): number {
  if (s.innings === 1) return firstInningsWinProb(s.score, s.wickets, s.legalBalls, ballsPerInnings);
  const chase = chaseWinProb(s.runsNeeded ?? 0, s.ballsLeft, 10 - s.wickets, ballsPerInnings);
  return 1 - chase;
}

/** Projected first-innings total (for display). */
export function projectedTotal(s: MatchState, ballsPerInnings = 120): number {
  return Math.round(s.score + expectedRuns(ballsPerInnings - s.legalBalls, 10 - s.wickets, ballsPerInnings));
}

/* ------------------------------------------------------------------------------------------ */
/* Tension                                                                                    */
/* ------------------------------------------------------------------------------------------ */

/**
 * Weights for the tension mix (sum of the three weights = 1, result scaled to 0-100):
 *   tension = 100 * ( W_CLOSE_STAGE * closeness * stage      ← a close game late on matters most
 *                   + W_STAGE       * stage                  ← death overs always carry some weight
 *                   + W_MOMENTUM    * momentum * (0.5 + 0.5 * stage) )   ← big swings, damped early
 *           + trigger bonuses (below), capped at 100.
 *
 *   closeness = 1 - |wp - 0.5| * 2
 *   stage     = 1st inns: 0.10 → 0.40 across the innings; 2nd inns: 0.45 → 1.0 (convex, death overs weigh most)
 *   momentum  = |Δ win prob over the last 6 deliveries| / 0.25, capped at 1
 */
export const WEIGHTS = { W_CLOSE_STAGE: 0.55, W_STAGE: 0.15, W_MOMENTUM: 0.3, MOMENTUM_FULL_SWING: 0.25 } as const;

export const TRIGGER_BONUS: Record<TriggerType, number> = {
  CLOSE_FINISH: 12,
  LAST_OVER: 8,
  HAT_TRICK_BALL: 15,
  COLLAPSE: 10,
  MILESTONE: 4,
  FAVOURITE_PLAYER_IN: 0, // personal, handled by the decider
};

export function stageWeight(s: MatchState, ballsPerInnings = 120): number {
  const p = clamp(s.legalBalls / ballsPerInnings);
  return s.innings === 1 ? 0.1 + 0.3 * p : 0.45 + 0.55 * p ** 1.5;
}

const pct = (x: number) => `${Math.min(99, Math.max(1, Math.round(x * 100)))}%`;

/** Triggers that hold for this state. `favouritePlayers` are full Cricsheet names. */
export function detectTriggers(s: MatchState, wpTeam1: number, favouritePlayers: string[] = []): Trigger[] {
  const out: Trigger[] = [];
  const bat = shortName(s.battingTeam);
  const live = !s.isMatchEnd && s.wickets < 10;

  if (s.innings === 2 && live && s.ballsLeft > 0 && s.ballsLeft <= 18 && (s.runsNeeded ?? 0) > 0) {
    const chase = 1 - wpTeam1;
    if (chase >= 0.25 && chase <= 0.75) {
      out.push({ type: "CLOSE_FINISH", detail: `${bat} need ${s.runsNeeded} off ${s.ballsLeft}, win chance ${pct(chase)}` });
    }
  }
  if (s.innings === 2 && live && s.ballsLeft > 0 && s.ballsLeft <= 6 && (s.runsNeeded ?? 0) > 0) {
    out.push({ type: "LAST_OVER", detail: `Last over: ${s.runsNeeded} needed off ${s.ballsLeft}` });
  }
  if (!s.isInningsEnd) {
    for (const b of s.batters) {
      if ((b.runs >= 45 && b.runs <= 49) || (b.runs >= 90 && b.runs <= 99)) {
        out.push({ type: "MILESTONE", detail: `${dn(b.name)} on ${b.runs} (${b.balls})`, player: b.name });
      }
    }
  }
  if (s.hatTrickBowler) {
    out.push({ type: "HAT_TRICK_BALL", detail: `${dn(s.hatTrickBowler)} is on a hat-trick`, player: s.hatTrickBowler });
  }
  if (s.lastBall.wickets.length > 0 && s.wicketsLast18 >= 3 && s.ballsLeft >= 12 && !s.isInningsEnd) {
    out.push({ type: "COLLAPSE", detail: `${bat} lost ${s.wicketsLast18} wickets in the last 3 overs, ${s.score}/${s.wickets}` });
  }
  if (!s.isMatchEnd) {
    // a favourite walking in only matters if there is time left for them to do something
    if (s.incomingBatter && favouritePlayers.includes(s.incomingBatter) && s.ballsLeft >= 12) {
      out.push({ type: "FAVOURITE_PLAYER_IN", detail: `${dn(s.incomingBatter)} walks out to bat`, player: s.incomingBatter });
    }
    if (s.incomingBowler && favouritePlayers.includes(s.incomingBowler)) {
      out.push({ type: "FAVOURITE_PLAYER_IN", detail: `${dn(s.incomingBowler)} comes on to bowl`, player: s.incomingBowler });
    }
  }
  return out;
}

/** Human-readable, factual reasons, built only from the state. */
export function buildReasons(
  s: MatchState,
  wpTeam1: number,
  momentumDelta: number,
  teams: [string, string],
  recent: MatchState[] = [s],
  favouriteTeam: string | null = null,
): string[] {
  const r: string[] = [];
  const bat = shortName(s.battingTeam);
  if (s.innings === 2 && s.runsNeeded != null && !s.isMatchEnd) {
    r.push(`${bat} need ${s.runsNeeded} off ${s.ballsLeft} balls${s.rrr != null ? ` (RRR ${s.rrr.toFixed(2)})` : ""}`);
  }
  // wickets in the last 6 deliveries of this innings, most recent first
  for (const p of [...recent].reverse()) {
    if (p.innings !== s.innings) continue;
    for (const d of p.dismissed) {
      const kind = p.lastBall.wickets.find((w) => w.playerOut === d.name)?.kind;
      r.push(`${dn(d.name)} out (${kind}) for ${d.runs} off ${d.balls}${p === s ? "" : ` at ${p.overs}`}`);
    }
  }
  // the fan's own team first
  const order: [string, number][] = [
    [teams[0], wpTeam1],
    [teams[1], 1 - wpTeam1],
  ];
  if (favouriteTeam === teams[1]) order.reverse();
  r.push(`Win chance: ${order.map(([team, p]) => `${shortName(team)} ${pct(p)}`).join(" · ")}`);
  if (momentumDelta >= 0.12) r.push(`Win chance swung ${Math.round(momentumDelta * 100)} pts in the last 6 balls`);
  for (const b of s.batters) if (b.runs >= 30) r.push(`${dn(b.name)} set on ${b.runs} (${b.balls})`);
  if (s.partnership.runs >= 40) r.push(`${s.partnership.runs}-run stand off ${s.partnership.balls} balls`);
  if (s.wicketsLast18 >= 2) r.push(`${s.wicketsLast18} wickets in the last 3 overs`);
  if (s.runsLast6 >= 15) r.push(`${s.runsLast6} runs off the last 6 balls`);
  if (s.innings === 2 && s.ballsLeft <= 30 && s.ballsLeft > 0 && !s.isMatchEnd) r.push(`Death overs: ${s.ballsLeft} balls left`);
  return r;
}

/** Index of the delivery n balls back, without crossing into the previous innings. */
export function windowStart(states: MatchState[], i: number, n: number): number {
  let j = i;
  while (j > 0 && i - j < n && states[j - 1].innings === states[i].innings) j--;
  return j;
}

/** Tension for every state in order (momentum needs the history). */
export function computeTimeline(
  states: MatchState[],
  teams: [string, string],
  favouritePlayers: string[] = [],
  ballsPerInnings = 120,
  favouriteTeam: string | null = null,
): TensionResult[] {
  const wps = states.map((s) => winProbTeam1(s, ballsPerInnings));
  return states.map((s, i) => {
    const wp = wps[i];
    const delta = Math.abs(wp - wps[windowStart(states, i, 6)]);
    const closeness = 1 - Math.abs(wp - 0.5) * 2;
    const stage = stageWeight(s, ballsPerInnings);
    const momentum = clamp(delta / WEIGHTS.MOMENTUM_FULL_SWING);
    const triggers = detectTriggers(s, wp, favouritePlayers);

    let score =
      100 *
      (WEIGHTS.W_CLOSE_STAGE * closeness * stage +
        WEIGHTS.W_STAGE * stage +
        WEIGHTS.W_MOMENTUM * momentum * (0.5 + 0.5 * stage));
    for (const t of triggers) score += TRIGGER_BONUS[t.type];
    // once the result is known nothing is at stake any more
    if (s.isMatchEnd) score = Math.min(score, 100 * WEIGHTS.W_STAGE * stage);
    score = Math.round(clamp(score, 0, 100));

    const reasons = buildReasons(s, wp, delta, teams, states.slice(Math.max(0, i - 5), i + 1), favouriteTeam);
    for (const t of triggers) if (!reasons.includes(t.detail)) reasons.push(t.detail);
    return { score, winProbTeam1: wp, closeness, stage, momentum, reasons, triggers };
  });
}
