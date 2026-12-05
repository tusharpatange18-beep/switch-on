import { describe, expect, it } from "vitest";
import { parseCricsheet, type CricsheetMatch } from "@/lib/cricsheet";
import { buildStates } from "@/lib/state";
import { getDemoMatch } from "@/lib/matches";

// A tiny hand-written fixture in Cricsheet format, used only to unit-test edge cases.
// (Demo data in the app is always the real Cricsheet files.)
const fixture: CricsheetMatch = {
  info: {
    dates: ["2020-01-01"],
    teams: ["Team A", "Team B"],
    venue: "Test Ground",
    outcome: { result: "no result" },
    overs: 20,
  },
  innings: [
    {
      team: "Team A",
      overs: [
        {
          over: 0,
          deliveries: [
            // 0: dot ball
            { batter: "A1", bowler: "B1", non_striker: "A2", runs: { batter: 0, extras: 0, total: 0 } },
            // 1: no-ball, batter run out going for a run (1 nb + 1 run off the bat)
            {
              batter: "A1",
              bowler: "B1",
              non_striker: "A2",
              runs: { batter: 1, extras: 1, total: 2 },
              extras: { noballs: 1 },
              wickets: [{ player_out: "A2", kind: "run out" }],
            },
            // 2: wide that goes for 4 (5 wides)
            {
              batter: "A1",
              bowler: "B1",
              non_striker: "A3",
              runs: { batter: 0, extras: 5, total: 5 },
              extras: { wides: 5 },
            },
            // 3: leg-byes
            {
              batter: "A1",
              bowler: "B1",
              non_striker: "A3",
              runs: { batter: 0, extras: 2, total: 2 },
              extras: { legbyes: 2 },
            },
            // 4: bowled
            {
              batter: "A3",
              bowler: "B1",
              non_striker: "A1",
              runs: { batter: 0, extras: 0, total: 0 },
              wickets: [{ player_out: "A3", kind: "bowled" }],
            },
            // 5,6,7: three more legal balls to finish the over
            { batter: "A4", bowler: "B1", non_striker: "A1", runs: { batter: 4, extras: 0, total: 4 } },
            { batter: "A4", bowler: "B1", non_striker: "A1", runs: { batter: 6, extras: 0, total: 6 } },
            { batter: "A4", bowler: "B1", non_striker: "A1", runs: { batter: 1, extras: 0, total: 1 } },
          ],
        },
      ],
    },
  ],
};

describe("parseCricsheet", () => {
  const m = parseCricsheet(fixture, "fixture");
  const states = buildStates(m);

  it("flags wides and no-balls as illegal deliveries", () => {
    expect(m.balls.map((b) => b.isLegal)).toEqual([true, false, false, true, true, true, true, true]);
  });

  it("handles a run out off a no-ball: wicket counts, ball does not, bowler not credited", () => {
    const b = m.balls[1];
    expect(b.wickets).toHaveLength(1);
    expect(b.wickets[0].bowlerCredited).toBe(false);
    const s = states[1];
    expect(s.score).toBe(2);
    expect(s.wickets).toBe(1);
    expect(s.legalBalls).toBe(1);
    expect(s.bowler.wickets).toBe(0);
    expect(s.bowler.runs).toBe(2); // no-ball + run off the bat are charged to the bowler
    expect(s.dismissed.map((d) => d.name)).toEqual(["A2"]);
    // the striker faced the no-ball
    expect(s.batters.find((x) => x.name === "A1")?.balls).toBe(2);
  });

  it("charges wides to the bowler but not as a ball faced; leg-byes are not charged", () => {
    const afterWide = states[2];
    expect(afterWide.score).toBe(7);
    expect(afterWide.legalBalls).toBe(1);
    expect(afterWide.bowler.runs).toBe(7);
    const afterLb = states[3];
    expect(afterLb.score).toBe(9);
    expect(afterLb.legalBalls).toBe(2);
    expect(afterLb.bowler.runs).toBe(7);
    expect(afterLb.batters.find((x) => x.name === "A1")?.balls).toBe(3);
    expect(afterLb.batters.find((x) => x.name === "A1")?.runs).toBe(1);
  });

  it("tracks overs, partnership, recent windows and the incoming batter", () => {
    const afterBowled = states[4];
    expect(afterBowled.wickets).toBe(2);
    expect(afterBowled.bowler.wickets).toBe(1);
    expect(afterBowled.partnership).toEqual({ runs: 0, balls: 0 });
    expect(afterBowled.incomingBatter).toBe("A4");
    const end = states[7];
    expect(end.overs).toBe("1.0");
    expect(end.score).toBe(20);
    expect(end.partnership).toEqual({ runs: 11, balls: 3 });
    // the over had exactly 6 legal balls, so the window covers every delivery incl. the no-ball and wide
    expect(end.runsLast6).toBe(20);
    expect(end.wicketsLast18).toBe(2);
    expect(end.isInningsEnd).toBe(true);
  });
});

describe("real data: IPL 2019 final", () => {
  const dm = getDemoMatch("ipl2019-final")!;
  const { states, match } = dm;

  it("reconstructs both innings totals and the 1-run result", () => {
    const firstEnd = states.filter((s) => s.innings === 1).at(-1)!;
    expect(firstEnd.score).toBe(149);
    expect(firstEnd.wickets).toBe(8);
    const last = states.at(-1)!;
    expect(last.innings).toBe(2);
    expect(last.target).toBe(150);
    expect(last.score).toBe(148);
    expect(last.wickets).toBe(7);
    expect(last.isMatchEnd).toBe(true);
    expect(match.info.outcomeText).toBe("MI won by 1 run");
  });

  it("knows CSK needed 9 off the last over", () => {
    const s = states.find((x) => x.innings === 2 && x.legalBalls === 114)!;
    expect(s.runsNeeded).toBe(9);
    expect(s.ballsLeft).toBe(6);
  });
});
