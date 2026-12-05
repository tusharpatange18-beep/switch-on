import type { NormalAlert, ParsedMatch, MatchState, Prefs, TensionResult } from "./types";
import { computeTimeline } from "./tension";
import { decide, normalAppAlerts, type DecisionResult } from "./decider";
import { allPlayers, resolvePlayer } from "./players";
import { resolveTeam } from "./teams";

export interface MatchRun {
  prefs: Prefs; // with team / players resolved to Cricsheet names for this match
  tensions: TensionResult[];
  decision: DecisionResult;
  normal: NormalAlert[];
}

/** Map free-text team / player names onto this match's squads. Unknown names are dropped. */
export function resolvePrefs(prefs: Prefs, match: ParsedMatch): Prefs {
  const squad = allPlayers(match.info.players);
  const players = prefs.favouritePlayers.map((p) => resolvePlayer(p, squad)).filter((p): p is string => !!p);
  return {
    ...prefs,
    favouriteTeam: resolveTeam(prefs.favouriteTeam, match.info.teams),
    favouritePlayers: [...new Set(players)],
  };
}

export function runMatch(match: ParsedMatch, states: MatchState[], rawPrefs: Prefs): MatchRun {
  const prefs = resolvePrefs(rawPrefs, match);
  const tensions = computeTimeline(states, match.info.teams, prefs.favouritePlayers, match.info.ballsPerInnings);
  const decision = decide(states, tensions, prefs, match.info.team1);
  const normal = normalAppAlerts(states, match.info.outcomeText);
  return { prefs, tensions, decision, normal };
}
