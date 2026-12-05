// Shared domain types for Switch On.

export interface Extras {
  wides: number;
  noballs: number;
  byes: number;
  legbyes: number;
  penalty: number;
}

export interface Dismissal {
  playerOut: string;
  kind: string;
  /** true when the bowler is credited with the wicket (not run out / retired etc.) */
  bowlerCredited: boolean;
}

/** One delivery, flattened from Cricsheet JSON. */
export interface Ball {
  /** index in the whole match (0-based, across innings) */
  idx: number;
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  /** over number, 0-based as in Cricsheet */
  over: number;
  /** delivery sequence within the over, 1-based (includes wides / no-balls) */
  seq: number;
  batter: string;
  nonStriker: string;
  bowler: string;
  runsBatter: number;
  runsExtras: number;
  runsTotal: number;
  extras: Extras;
  wickets: Dismissal[];
  /** false for wides and no-balls (they don't count towards the over) */
  isLegal: boolean;
}

export interface MatchInfo {
  id: string;
  title: string;
  date: string;
  venue: string;
  city?: string;
  stage?: string;
  teams: [string, string];
  /** team that batted first */
  team1: string;
  team2: string;
  players: Record<string, string[]>;
  outcome: { winner?: string; byRuns?: number; byWickets?: number; result?: string };
  outcomeText: string;
  ballsPerInnings: number;
}

export interface ParsedMatch {
  info: MatchInfo;
  balls: Ball[];
}

export interface BatterLine {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
}

export interface BowlerLine {
  name: string;
  legalBalls: number;
  runs: number;
  wickets: number;
}

/** Snapshot of the match immediately after a delivery. */
export interface MatchState {
  ballIdx: number;
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  score: number;
  wickets: number;
  legalBalls: number;
  /** e.g. "19.4" */
  overs: string;
  ballsLeft: number;
  /** null in the first innings */
  target: number | null;
  runsNeeded: number | null;
  crr: number;
  rrr: number | null;
  /** batters at the crease after this ball (dismissed batter removed) */
  batters: BatterLine[];
  /** batter dismissed on this ball, if any */
  dismissed: BatterLine[];
  bowler: BowlerLine;
  partnership: { runs: number; balls: number };
  wicketsLast18: number;
  runsLast6: number;
  /** bowler of the next delivery, if they have taken wickets with their last two deliveries */
  hatTrickBowler: string | null;
  /** a batter who walks in for the next ball (new to the crease this innings) */
  incomingBatter: string | null;
  /** a bowler who bowls the next ball and has not bowled yet this innings */
  incomingBowler: string | null;
  isOverEnd: boolean;
  isInningsEnd: boolean;
  isMatchEnd: boolean;
  firstInningsTotal: number | null;
  lastBall: Ball;
}

export type TriggerType =
  | "CLOSE_FINISH"
  | "MILESTONE"
  | "HAT_TRICK_BALL"
  | "COLLAPSE"
  | "LAST_OVER"
  | "FAVOURITE_PLAYER_IN";

export interface Trigger {
  type: TriggerType;
  /** factual one-liner built from the state */
  detail: string;
  /** player the trigger is about, if any */
  player?: string;
}

export interface TensionResult {
  /** 0-100 */
  score: number;
  /** probability that the team batting first wins (0-1) */
  winProbTeam1: number;
  closeness: number;
  stage: number;
  momentum: number;
  reasons: string[];
  triggers: Trigger[];
}

export type Mode =
  | "close-finish"
  | "team-in-trouble"
  | "player-moments"
  | "milestones"
  | "collapse"
  | "hat-trick";

export type Sensitivity = "low" | "medium" | "high";
export type Language = "en" | "hinglish";

export interface Prefs {
  favouriteTeam: string | null;
  favouritePlayers: string[];
  modes: Mode[];
  sensitivity: Sensitivity;
  language: Language;
}

export type PingKind = "switch-on" | "relax";

export interface Ping {
  kind: PingKind;
  ballIdx: number;
  overs: string;
  innings: 1 | 2;
  personalScore: number;
  tension: number;
  /** highest-priority trigger behind this ping, if any */
  trigger: Trigger | null;
  triggers: Trigger[];
  reasons: string[];
}

export interface NormalAlert {
  ballIdx: number;
  overs: string;
  innings: 1 | 2;
  kind: "wicket" | "fifty" | "hundred" | "big-over" | "innings-break" | "result";
  text: string;
}

export interface Alert {
  title: string;
  body: string;
  whyNow: string;
  source: "cache" | "ai" | "template";
}
