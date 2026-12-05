import { describe, expect, it } from "vitest";
import { getDemoMatch } from "@/lib/matches";
import { runMatch } from "@/lib/pipeline";
import { PROFILES } from "@/lib/profiles";
import { chaseWinProb, computeTimeline, detectTriggers } from "@/lib/tension";
import { COOLDOWN_BALLS, MAX_PINGS, PRIORITY, decide } from "@/lib/decider";
import type { Prefs, TensionResult } from "@/lib/types";

const final = getDemoMatch("ipl2019-final")!;
const oneSided = getDemoMatch("ipl2019-csk-dc")!;
const neutral: Prefs = { favouriteTeam: null, favouritePlayers: [], modes: ["close-finish"], sensitivity: "medium", language: "en" };

describe("win probability", () => {
  it("is monotonic in runs needed, balls left and wickets", () => {
    expect(chaseWinProb(10, 12, 5)).toBeGreaterThan(chaseWinProb(20, 12, 5));
    expect(chaseWinProb(20, 18, 5)).toBeGreaterThan(chaseWinProb(20, 12, 5));
    expect(chaseWinProb(20, 12, 6)).toBeGreaterThan(chaseWinProb(20, 12, 2));
    expect(chaseWinProb(0, 6, 3)).toBe(1);
    expect(chaseWinProb(5, 0, 3)).toBe(0);
  });
  it("calls 9 off the last over with 5 wickets roughly a coin flip", () => {
    const p = chaseWinProb(9, 6, 5);
    expect(p).toBeGreaterThan(0.35);
    expect(p).toBeLessThan(0.65);
  });
});

describe("close finish (IPL 2019 final)", () => {
  it("raises CLOSE_FINISH in the last 3 overs and pings a neutral fan for it", () => {
    const run = runMatch(final.match, final.states, neutral);
    const cf = run.decision.pings.find((p) => p.trigger?.type === "CLOSE_FINISH");
    expect(cf).toBeDefined();
    const s = final.states[cf!.ballIdx];
    expect(s.innings).toBe(2);
    expect(s.ballsLeft).toBeLessThanOrEqual(18);
  });
  it("pings the 'thrillers only' fan for the last over", () => {
    const thrillers = PROFILES.find((p) => p.id === "neutral-thrillers")!;
    const run = runMatch(final.match, final.states, thrillers.prefs);
    const types = run.decision.pings.map((p) => p.trigger?.type);
    expect(types).toContain("LAST_OVER");
    const lo = run.decision.pings.find((p) => p.trigger?.type === "LAST_OVER")!;
    expect(final.states[lo.ballIdx].runsNeeded).toBe(9);
  });
  it("stays well below the normal app's alert count", () => {
    for (const p of PROFILES) {
      const run = runMatch(final.match, final.states, p.prefs);
      const n = run.decision.pings.filter((x) => x.kind === "switch-on").length;
      expect(n).toBeGreaterThan(0);
      expect(n).toBeLessThanOrEqual(MAX_PINGS);
      expect(run.normal.length).toBeGreaterThan(15);
    }
  });
});

describe("one-sided match (CSK beat DC by 80 runs)", () => {
  it("gives at most 1 switch-on ping for every preset profile and a neutral fan", () => {
    for (const prefs of [...PROFILES.map((p) => p.prefs), neutral]) {
      const run = runMatch(oneSided.match, oneSided.states, prefs);
      expect(run.decision.pings.filter((p) => p.kind === "switch-on").length).toBeLessThanOrEqual(1);
    }
  });
  it("sends one 'you can relax' message after a ping once the game dies", () => {
    const run = runMatch(oneSided.match, oneSided.states, PROFILES[0].prefs);
    expect(run.decision.pings.filter((p) => p.kind === "relax")).toHaveLength(1);
  });
});

describe("cooldown", () => {
  it("never pings twice within 12 deliveries unless the new trigger has higher priority", () => {
    for (const dm of [final, oneSided]) {
      for (const p of PROFILES) {
        const pings = runMatch(dm.match, dm.states, p.prefs).decision.pings.filter((x) => x.kind === "switch-on");
        for (let i = 1; i < pings.length; i++) {
          const gap = pings[i].ballIdx - pings[i - 1].ballIdx;
          const pr = (x: (typeof pings)[number]) => (x.trigger ? PRIORITY[x.trigger.type] : PRIORITY.TENSION);
          if (gap < COOLDOWN_BALLS) expect(pr(pings[i])).toBeGreaterThan(pr(pings[i - 1]));
        }
      }
    }
  });
  it("spaces pings when tension stays maxed out", () => {
    const states = final.states;
    const flat: TensionResult[] = states.map(() => ({
      score: 100,
      winProbTeam1: 0.5,
      closeness: 1,
      stage: 1,
      momentum: 0,
      reasons: [],
      triggers: [],
    }));
    // make it "rising" on every ball by nudging the score up and down
    flat.forEach((t, i) => (t.score = i % 2 ? 100 : 95));
    const d = decide(states, flat, { ...neutral, sensitivity: "high" }, final.match.info.team1);
    expect(d.pings.length).toBeGreaterThan(0);
    for (let i = 1; i < d.pings.length; i++) expect(d.pings[i].ballIdx - d.pings[i - 1].ballIdx).toBeGreaterThanOrEqual(COOLDOWN_BALLS);
  });
});

describe("milestone trigger", () => {
  it("fires while Watson is in the 45-49 band in the final", () => {
    const tl = computeTimeline(final.states, final.match.info.teams);
    const hits = final.states
      .map((s, i) => ({ s, t: tl[i] }))
      .filter(({ t }) => t.triggers.some((x) => x.type === "MILESTONE" && x.player === "SR Watson"));
    expect(hits.length).toBeGreaterThan(0);
    for (const { s } of hits) {
      const w = s.batters.find((b) => b.name === "SR Watson")!;
      expect((w.runs >= 45 && w.runs <= 49) || (w.runs >= 90 && w.runs <= 99)).toBe(true);
    }
  });
  it("pings a milestone fan once per batter per band", () => {
    const prefs: Prefs = { ...neutral, modes: ["milestones"] };
    const run = runMatch(final.match, final.states, prefs);
    const ms = run.decision.pings.filter((p) => p.trigger?.type === "MILESTONE");
    expect(ms.length).toBeGreaterThan(0);
    const keys = ms.map((p) => p.trigger!.player);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("does not fire for a dismissed or out-of-band batter", () => {
    const s = final.states.find((x) => x.innings === 2 && x.legalBalls === 6)!;
    expect(detectTriggers(s, 0.5).some((t) => t.type === "MILESTONE")).toBe(false);
  });
});

describe("team in trouble", () => {
  it("treats a tight finish as wanted for a fan whose team is playing, even without 'close-finish'", () => {
    const prefs: Prefs = { favouriteTeam: "CSK", favouritePlayers: ["Dhoni"], modes: ["team-in-trouble", "player-moments"], sensitivity: "low", language: "en" };
    const run = runMatch(final.match, final.states, prefs);
    expect(run.decision.pings.some((p) => p.trigger?.type === "CLOSE_FINISH" || p.trigger?.type === "LAST_OVER")).toBe(true);
  });
});

describe("favourite player", () => {
  it("pings the CSK fan when Dhoni walks out in the final", () => {
    const run = runMatch(final.match, final.states, PROFILES[0].prefs);
    const fav = run.decision.pings.find((p) => p.trigger?.type === "FAVOURITE_PLAYER_IN");
    expect(fav?.trigger?.player).toBe("MS Dhoni");
  });
});
