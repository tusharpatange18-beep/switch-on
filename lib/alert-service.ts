/** Server: resolve the copy for one ping. Order: precomputed cache -> live AI -> template. */
import finalCache from "@/data/cache/ipl2019-final.json";
import oneSidedCache from "@/data/cache/ipl2019-csk-dc.json";
import { getDemoMatch } from "./matches";
import { runMatch } from "./pipeline";
import { alertCacheKey, buildAlertInput, templateAlert } from "./alerts";
import { writeAlertAI } from "./ai";
import { AlertSchema } from "./schemas";
import type { Alert, Ping, Prefs } from "./types";

type CacheFile = Record<string, { title: string; body: string; whyNow: string }>;
const CACHE: Record<string, CacheFile> = {
  "ipl2019-final": finalCache as CacheFile,
  "ipl2019-csk-dc": oneSidedCache as CacheFile,
};

export function lookupCache(matchId: string, key: string): Alert | null {
  const hit = CACHE[matchId]?.[key];
  if (!hit) return null;
  const ok = AlertSchema.safeParse(hit);
  return ok.success ? { ...ok.data, source: "cache" } : null;
}

export async function resolveAlert(matchId: string, ballIdx: number, kind: Ping["kind"], prefs: Prefs): Promise<Alert | null> {
  const dm = getDemoMatch(matchId);
  if (!dm) return null;
  // Recompute server-side: the client only says *which* ping; the facts come from the real data.
  const run = runMatch(dm.match, dm.states, prefs);
  const ping = run.decision.pings.find((p) => p.ballIdx === ballIdx && p.kind === kind);
  if (!ping) return null;
  const input = buildAlertInput(dm.match.info, dm.states[ballIdx], run.tensions[ballIdx], ping, run.prefs);

  const cached = lookupCache(matchId, alertCacheKey(matchId, ballIdx, kind, run.prefs));
  if (cached) return cached;
  // what this fan was already told earlier in the match (saved copy, else the template), so the AI doesn't repeat itself
  const earlier = run.decision.pings
    .filter((p) => p.ballIdx < ballIdx)
    .map(
      (p) =>
        lookupCache(matchId, alertCacheKey(matchId, p.ballIdx, p.kind, run.prefs)) ??
        templateAlert(buildAlertInput(dm.match.info, dm.states[p.ballIdx], run.tensions[p.ballIdx], p, run.prefs)),
    );
  const ai = await writeAlertAI(input, earlier);
  if (ai) return { ...ai, source: "ai" };
  return templateAlert(input);
}
