import type { Ball, Dismissal, Extras, MatchInfo, ParsedMatch } from "./types";
import { shortName } from "./teams";

// Minimal shape of the Cricsheet JSON format (v1.x) that we rely on.
interface CsDelivery {
  batter: string;
  bowler: string;
  non_striker: string;
  runs: { batter: number; extras: number; total: number };
  extras?: Partial<Extras>;
  wickets?: { player_out: string; kind: string }[];
}
interface CsInnings {
  team: string;
  overs: { over: number; deliveries: CsDelivery[] }[];
  super_over?: boolean;
  target?: { runs: number; overs: number };
}
export interface CricsheetMatch {
  info: {
    dates: string[];
    teams: string[];
    venue: string;
    city?: string;
    event?: { name?: string; stage?: string; match_number?: number };
    players?: Record<string, string[]>;
    outcome?: { winner?: string; by?: { runs?: number; wickets?: number }; result?: string };
    overs?: number;
    balls_per_over?: number;
  };
  innings: CsInnings[];
}

/** Dismissal kinds that are NOT credited to the bowler. */
const NON_BOWLER_KINDS = new Set([
  "run out",
  "retired hurt",
  "retired out",
  "obstructing the field",
  "timed out",
  "handled the ball",
]);

export function isBowlerWicket(kind: string): boolean {
  return !NON_BOWLER_KINDS.has(kind);
}

function outcomeText(info: CricsheetMatch["info"]): string {
  const o = info.outcome ?? {};
  if (o.winner && o.by?.runs != null) return `${shortName(o.winner)} won by ${o.by.runs} run${o.by.runs === 1 ? "" : "s"}`;
  if (o.winner && o.by?.wickets != null) return `${shortName(o.winner)} won by ${o.by.wickets} wicket${o.by.wickets === 1 ? "" : "s"}`;
  if (o.result) return o.result;
  return "Result unavailable";
}

/** Parse a Cricsheet JSON match into a flat list of deliveries (super overs are ignored). */
export function parseCricsheet(raw: CricsheetMatch, id: string): ParsedMatch {
  const regular = raw.innings.filter((i) => !i.super_over).slice(0, 2);
  if (regular.length === 0) throw new Error("Match has no innings");
  const team1 = regular[0].team;
  const team2 = raw.info.teams.find((t) => t !== team1) ?? raw.info.teams[1];

  const balls: Ball[] = [];
  regular.forEach((inn, i) => {
    const innings = (i + 1) as 1 | 2;
    const bowlingTeam = inn.team === team1 ? team2 : team1;
    for (const over of inn.overs) {
      over.deliveries.forEach((d, k) => {
        const extras: Extras = {
          wides: d.extras?.wides ?? 0,
          noballs: d.extras?.noballs ?? 0,
          byes: d.extras?.byes ?? 0,
          legbyes: d.extras?.legbyes ?? 0,
          penalty: d.extras?.penalty ?? 0,
        };
        const wickets: Dismissal[] = (d.wickets ?? []).map((w) => ({
          playerOut: w.player_out,
          kind: w.kind,
          bowlerCredited: isBowlerWicket(w.kind),
        }));
        balls.push({
          idx: balls.length,
          innings,
          battingTeam: inn.team,
          bowlingTeam,
          over: over.over,
          seq: k + 1,
          batter: d.batter,
          nonStriker: d.non_striker,
          bowler: d.bowler,
          runsBatter: d.runs.batter,
          runsExtras: d.runs.extras,
          runsTotal: d.runs.total,
          extras,
          wickets,
          isLegal: extras.wides === 0 && extras.noballs === 0,
        });
      });
    }
  });

  const stage = raw.info.event?.stage;
  const season = raw.info.dates[0].slice(0, 4);
  const info: MatchInfo = {
    id,
    title: `${raw.info.event?.name === "Indian Premier League" ? "IPL" : raw.info.event?.name ?? "T20"} ${season}${
      stage ? ` ${stage}` : raw.info.event?.match_number ? ` · Match ${raw.info.event.match_number}` : ""
    }`,
    date: raw.info.dates[0],
    venue: raw.info.venue,
    city: raw.info.city,
    stage,
    teams: [team1, team2],
    team1,
    team2,
    players: raw.info.players ?? {},
    outcome: {
      winner: raw.info.outcome?.winner,
      byRuns: raw.info.outcome?.by?.runs,
      byWickets: raw.info.outcome?.by?.wickets,
      result: raw.info.outcome?.result,
    },
    outcomeText: outcomeText(raw.info),
    ballsPerInnings: (raw.info.overs ?? 20) * (raw.info.balls_per_over ?? 6),
  };
  return { info, balls };
}

/** Cricket notation for a count of legal balls, e.g. 117 -> "19.3". */
export function oversNotation(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}
