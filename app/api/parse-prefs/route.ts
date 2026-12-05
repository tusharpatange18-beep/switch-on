import { ParsePrefsRequest } from "@/lib/schemas";
import { parsePrefsAI } from "@/lib/ai";
import { parsePrefsRules } from "@/lib/prefs-rules";
import { getDemoMatches } from "@/lib/matches";
import { allPlayers } from "@/lib/players";
import { DEFAULT_PREFS } from "@/lib/profiles";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ prefs: DEFAULT_PREFS, source: "default" });
  }
  const req = ParsePrefsRequest.safeParse(body);
  if (!req.success) return Response.json({ prefs: DEFAULT_PREFS, source: "default" });

  const ai = await parsePrefsAI(req.data.text);
  if (ai) return Response.json({ prefs: ai, source: "ai" });

  // No key / error / invalid JSON: keyword rules, still editable as chips in the UI.
  const squad = getDemoMatches().flatMap((m) => allPlayers(m.match.info.players));
  return Response.json({ prefs: parsePrefsRules(req.data.text, squad), source: "rules" });
}
