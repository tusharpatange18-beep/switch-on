import type { Ball, BatterLine, BowlerLine, MatchState, ParsedMatch } from "./types";
import { oversNotation } from "./cricsheet";

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Replays the deliveries and returns one MatchState per ball (state[i] = state right after balls[i]).
 * Pure: depends only on the parsed match. "Incoming" fields peek one delivery ahead, which mirrors
 * a live feed announcing the new batter / bowler before the next ball.
 */
export function buildStates(match: ParsedMatch): MatchState[] {
  const { balls, info } = match;
  const perInnings = info.ballsPerInnings;

  // First delivery at which each player appears (as batter or bowler) in each innings.
  const firstBat = new Map<string, number>();
  const firstBowl = new Map<string, number>();
  for (const b of balls) {
    for (const p of [b.batter, b.nonStriker]) {
      const k = `${b.innings}|${p}`;
      if (!firstBat.has(k)) firstBat.set(k, b.idx);
    }
    const kb = `${b.innings}|${b.bowler}`;
    if (!firstBowl.has(kb)) firstBowl.set(kb, b.idx);
  }

  const states: MatchState[] = [];
  let firstInningsTotal: number | null = null;

  let inns = 0;
  let score = 0;
  let wickets = 0;
  let legal = 0;
  let partRuns = 0;
  let partBalls = 0;
  let batters = new Map<string, BatterLine>();
  let bowlers = new Map<string, BowlerLine>();
  let streak = new Map<string, number>();
  // legal-ball count *after* each delivery of this innings, for rolling windows
  let window: { legalAfter: number; runs: number; wkts: number }[] = [];

  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    if (b.innings !== inns) {
      if (inns === 1) firstInningsTotal = score;
      inns = b.innings;
      score = wickets = legal = partRuns = partBalls = 0;
      batters = new Map();
      bowlers = new Map();
      streak = new Map();
      window = [];
    }

    const bat = (name: string) => {
      let l = batters.get(name);
      if (!l) {
        l = { name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
        batters.set(name, l);
      }
      return l;
    };
    const striker = bat(b.batter);
    bat(b.nonStriker);
    let bowl = bowlers.get(b.bowler);
    if (!bowl) {
      bowl = { name: b.bowler, legalBalls: 0, runs: 0, wickets: 0 };
      bowlers.set(b.bowler, bowl);
    }

    // Batter: runs off the bat; a ball is faced unless it is a wide.
    striker.runs += b.runsBatter;
    if (b.extras.wides === 0) striker.balls += 1;
    if (b.runsBatter === 4) striker.fours += 1;
    if (b.runsBatter === 6) striker.sixes += 1;

    // Bowler: byes, leg-byes and penalty runs are not charged to the bowler.
    bowl.runs += b.runsTotal - b.extras.byes - b.extras.legbyes - b.extras.penalty;
    if (b.isLegal) bowl.legalBalls += 1;

    score += b.runsTotal;
    if (b.isLegal) legal += 1;
    partRuns += b.runsTotal;
    if (b.isLegal) partBalls += 1;

    const dismissed: BatterLine[] = [];
    let bowlerWkts = 0;
    for (const w of b.wickets) {
      wickets += 1;
      const l = bat(w.playerOut);
      l.out = true;
      dismissed.push({ ...l });
      if (w.bowlerCredited) bowlerWkts += 1;
    }
    bowl.wickets += bowlerWkts;
    if (b.wickets.length > 0) {
      partRuns = 0;
      partBalls = 0;
    }

    // Hat-trick tracking: consecutive wicket-taking deliveries by the same bowler.
    // A wide / no-ball without a wicket does not break the sequence.
    const prev = streak.get(b.bowler) ?? 0;
    if (bowlerWkts > 0) streak.set(b.bowler, prev + bowlerWkts);
    else if (b.isLegal) streak.set(b.bowler, 0);

    window.push({ legalAfter: legal, runs: b.runsTotal, wkts: b.wickets.length });
    const inLast = (n: number) => window.filter((w) => w.legalAfter > legal - n);
    const wicketsLast18 = inLast(18).reduce((s, w) => s + w.wkts, 0);
    const runsLast6 = inLast(6).reduce((s, w) => s + w.runs, 0);

    const next: Ball | undefined = balls[i + 1];
    const sameInningsNext = next && next.innings === b.innings ? next : undefined;
    const isInningsEnd = !sameInningsNext;
    const isMatchEnd = !next;
    const isOverEnd = isInningsEnd || (sameInningsNext !== undefined && sameInningsNext.over !== b.over);

    // Who is at the crease after this ball.
    let creaseNames: string[];
    if (sameInningsNext) creaseNames = [sameInningsNext.batter, sameInningsNext.nonStriker];
    else creaseNames = [b.batter, b.nonStriker].filter((n) => !batters.get(n)?.out);
    const crease = creaseNames.map((n) => ({ ...bat(n) }));

    let incomingBatter: string | null = null;
    let incomingBowler: string | null = null;
    let hatTrickBowler: string | null = null;
    if (next) {
      for (const p of [next.batter, next.nonStriker]) {
        if (firstBat.get(`${next.innings}|${p}`) === next.idx && next.innings === b.innings) incomingBatter = p;
      }
      if (firstBowl.get(`${next.innings}|${next.bowler}`) === next.idx) incomingBowler = next.bowler;
      if (sameInningsNext && (streak.get(next.bowler) ?? 0) >= 2) hatTrickBowler = next.bowler;
    }

    const target = b.innings === 2 && firstInningsTotal != null ? firstInningsTotal + 1 : null;
    const ballsLeft = perInnings - legal;
    const runsNeeded = target != null ? Math.max(0, target - score) : null;

    states.push({
      ballIdx: b.idx,
      innings: b.innings,
      battingTeam: b.battingTeam,
      bowlingTeam: b.bowlingTeam,
      score,
      wickets,
      legalBalls: legal,
      overs: oversNotation(legal),
      ballsLeft,
      target,
      runsNeeded,
      crr: legal > 0 ? round2((score / legal) * 6) : 0,
      rrr: runsNeeded != null && ballsLeft > 0 ? round2((runsNeeded / ballsLeft) * 6) : null,
      batters: crease,
      dismissed,
      bowler: { ...bowl },
      partnership: { runs: partRuns, balls: partBalls },
      wicketsLast18,
      runsLast6,
      hatTrickBowler,
      incomingBatter,
      incomingBowler,
      isOverEnd,
      isInningsEnd,
      isMatchEnd,
      firstInningsTotal: b.innings === 2 ? firstInningsTotal : null,
      lastBall: b,
    });
  }
  return states;
}

/** Bowler figures in the usual "3.4-0-27-2" style (overs-runs-wickets, maidens omitted). */
export function bowlerFigures(b: BowlerLine): string {
  return `${oversNotation(b.legalBalls)}-${b.runs}-${b.wickets}`;
}
