/**
 * Replays both demo matches for the 3 preset fan profiles (in English and Hinglish), asks Gemini
 * to write each ping and saves the validated alerts to data/cache/<matchId>.json.
 *
 *   GEMINI_API_KEY=... npm run precompute        (or put the key in .env.local)
 *   npm run precompute -- --force                   (rewrite existing entries)
 *
 * At runtime the app serves these first, then live AI, then templates, so the deployed demo needs no key.
 */
import fs from "node:fs";
import path from "node:path";

try {
  process.loadEnvFile(".env.local");
} catch {
  /* no .env.local: fine */
}

async function main() {
  const { getDemoMatches } = await import("../lib/matches");
  const { PROFILES } = await import("../lib/profiles");
  const { runMatch } = await import("../lib/pipeline");
  const { alertCacheKey, buildAlertInput, templateAlert } = await import("../lib/alerts");
  const { writeAlertAI, getClient } = await import("../lib/ai");

  if (!getClient()) {
    console.error("GEMINI_API_KEY is not set. Set it (or add it to .env.local) and run again.");
    console.error("Without it the app still works: alerts fall back to deterministic templates.");
    process.exit(1);
  }
  const force = process.argv.includes("--force");
  let written = 0;
  let failed = 0;

  for (const dm of getDemoMatches()) {
    const file = path.join("data", "cache", `${dm.id}.json`);
    const cache: Record<string, unknown> = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
    for (const profile of PROFILES) {
      for (const language of ["en", "hinglish"] as const) {
        const run = runMatch(dm.match, dm.states, { ...profile.prefs, language });
        // the copy this fan has already been sent in this match, in order (AI or template)
        const earlier: { title: string; body: string; whyNow: string }[] = [];
        for (const ping of [...run.decision.pings].sort((a, b) => a.ballIdx - b.ballIdx)) {
          const key = alertCacheKey(dm.id, ping.ballIdx, ping.kind, run.prefs);
          if (cache[key] && !force) {
            earlier.push(cache[key] as { title: string; body: string; whyNow: string });
            continue;
          }
          const input = buildAlertInput(dm.match.info, dm.states[ping.ballIdx], run.tensions[ping.ballIdx], ping, run.prefs);
          // stay under the free tier's requests-per-minute limit
          await new Promise((r) => setTimeout(r, 5000));
          const alert = await writeAlertAI(input, earlier);
          if (alert) {
            cache[key] = alert;
            earlier.push(alert);
            written++;
            console.log(`✓ ${dm.id} ${profile.id} ${language} ${ping.overs}  ${alert.title} — ${alert.body}`);
          } else {
            failed++;
            const t = templateAlert(input);
            earlier.push(t);
            delete cache[key];
            console.log(`✗ ${dm.id} ${profile.id} ${language} ${ping.overs}  (AI failed; runtime will use template: ${t.title})`);
          }
        }
      }
    }
    fs.writeFileSync(file, JSON.stringify(cache, null, 2) + "\n");
  }
  console.log(`\nDone. ${written} alerts written, ${failed} left to templates.`);
}

main();
