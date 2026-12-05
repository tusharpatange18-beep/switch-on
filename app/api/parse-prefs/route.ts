import { ParsePrefsRequest } from "@/lib/schemas";
import { parsePrefsAI } from "@/lib/ai";
import { findTeamInText, parsePrefsRules } from "@/lib/prefs-rules";
import { getDemoMatches } from "@/lib/matches";
import { allPlayers, findPlayersInText, matchPlayer, playerTeams, type PlayerMatch } from "@/lib/players";
import { DEFAULT_PREFS } from "@/lib/profiles";
import { resolveTeam } from "@/lib/teams";
import type { Prefs } from "@/lib/types";

function squadInfo() {
  const matches = getDemoMatches();
  const squad = [...new Set(matches.flatMap((m) => allPlayers(m.match.info.players)))];
  const teamsOf = playerTeams(matches.map((m) => m.match.info.players));
  const teams = [...new Set(matches.flatMap((m) => m.match.info.teams))];
  return { squad, teamsOf, teams };
}

/** Map the names the model returned (as the fan typed them) onto Cricsheet names. */
function resolveAiPlayers(prefs: Prefs, text: string): { prefs: Prefs; ambiguous: PlayerMatch[] } {
  const { squad, teamsOf, teams } = squadInfo();
  const fav = resolveTeam(prefs.favouriteTeam, teams) ?? prefs.favouriteTeam;
  const players: string[] = [];
  const ambiguous: PlayerMatch[] = [];
  for (const typed of prefs.favouritePlayers) {
    const m = matchPlayer(typed, squad, teamsOf, fav);
    if (m.player) players.push(m.player);
    else if (m.options.length > 1) ambiguous.push(m);
    else players.push(typed); // not in our demo squads: keep what the fan wrote, as an editable chip
  }
  // the model may miss a nickname; the text scan catches it (e.g. "Hitman")
  for (const p of findPlayersInText(text, squad, teamsOf, fav).players) if (!players.includes(p)) players.push(p);
  return { prefs: { ...prefs, favouriteTeam: fav, favouritePlayers: [...new Set(players)].slice(0, 5) }, ambiguous };
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ prefs: DEFAULT_PREFS, source: "default", ambiguous: [] });
  }
  const req = ParsePrefsRequest.safeParse(body);
  if (!req.success) return Response.json({ prefs: DEFAULT_PREFS, source: "default", ambiguous: [] });
  const text = req.data.text;

  const ai = await parsePrefsAI(text);
  if (ai) {
    const { prefs, ambiguous } = resolveAiPlayers(ai, text);
    return Response.json({ prefs, source: "ai", ambiguous });
  }

  // No key / error / invalid JSON: keyword rules, still editable as chips in the UI.
  const { squad, teamsOf } = squadInfo();
  const prefs = parsePrefsRules(text, squad, teamsOf);
  const { ambiguous } = findPlayersInText(text, squad, teamsOf, findTeamInText(text));
  return Response.json({ prefs, source: "rules", ambiguous });
}
