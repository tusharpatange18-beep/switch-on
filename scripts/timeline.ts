/**
 * Prints a text timeline for each demo match and preset profile:
 *   over-by-over score, win chance, tension (max in the over) and the pings that fired.
 * Usage: npm run timeline [-- --balls]   (--balls prints every delivery of the last 5 overs too)
 */
import { getDemoMatches } from "../lib/matches";
import { PROFILES } from "../lib/profiles";
import { runMatch } from "../lib/pipeline";
import { shortName } from "../lib/teams";

const showBalls = process.argv.includes("--balls");

for (const dm of getDemoMatches()) {
  const { info } = dm.match;
  console.log("\n" + "=".repeat(96));
  console.log(`${dm.label}  ·  ${info.venue}  ·  ${info.outcomeText}`);
  console.log("=".repeat(96));

  const runs = PROFILES.map((p) => ({ p, run: runMatch(dm.match, dm.states, p.prefs) }));
  const base = runs[0].run;
  const t1 = shortName(info.team1);

  console.log(`inn over  score     ${t1.padEnd(4)}win  tension(max)  pings  [${runs.map((r, i) => `${i + 1}=${r.p.id}`).join(", ")}]`);
  for (let i = 0; i < dm.states.length; i++) {
    const s = dm.states[i];
    const pingHere = runs
      .map((r, k) => ({ k, ping: r.run.decision.pings.find((p) => p.ballIdx === s.ballIdx) }))
      .filter((x) => x.ping);
    const lateBall = showBalls && s.innings === 2 && s.legalBalls >= 90;
    if (!s.isOverEnd && pingHere.length === 0 && !lateBall) continue;

    // max tension within the over so far
    let maxT = 0;
    for (let j = i; j >= 0 && dm.states[j].lastBall.over === s.lastBall.over && dm.states[j].innings === s.innings; j--) {
      maxT = Math.max(maxT, base.tensions[j].score);
    }
    const t = base.tensions[i];
    const bar = "█".repeat(Math.round(t.score / 5)).padEnd(20, "·");
    const pingTxt = pingHere
      .map((x) => `#${x.k + 1}${x.ping!.kind === "relax" ? " RELAX" : ""}:${x.ping!.trigger?.type ?? "TENSION"}(${x.ping!.personalScore})`)
      .join(" ");
    const tag = s.isOverEnd ? "" : "  ·ball";
    console.log(
      `${s.innings}   ${s.overs.padStart(4)}  ${`${s.score}/${s.wickets}`.padEnd(8)}  ${String(Math.round(t.winProbTeam1 * 100)).padStart(3)}%  ${String(t.score).padStart(3)} (${String(maxT).padStart(3)}) ${bar}  ${pingTxt}${tag}`,
    );
  }

  for (const { p, run } of runs) {
    console.log(`\n  ▸ ${p.name} (${p.prefs.sensitivity}, threshold ${run.decision.threshold}) → ${run.decision.pings.filter((x) => x.kind === "switch-on").length} pings vs normal app ${run.normal.length} alerts`);
    for (const ping of run.decision.pings) {
      const s = dm.states[ping.ballIdx];
      console.log(
        `     ${ping.kind === "relax" ? "RELAX " : "PING  "} inn ${ping.innings} ${ping.overs.padStart(4)}  ${shortName(s.battingTeam)} ${s.score}/${s.wickets}  personal ${ping.personalScore}  ${ping.trigger ? ping.trigger.detail : "tension crossed threshold"}`,
      );
      console.log(`            why: ${ping.reasons.slice(0, 4).join(" | ")}`);
    }
  }
}
