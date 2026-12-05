import { describe, expect, it } from "vitest";
import { getDemoMatch, getDemoMatches } from "@/lib/matches";
import { runMatch } from "@/lib/pipeline";
import { PROFILES } from "@/lib/profiles";
import { buildAlertInput, templateAlert, usesFullNames, writtenFromFansSide } from "@/lib/alerts";
import { allPlayers, displayName, findPlayersInText, matchPlayer, playerTeams } from "@/lib/players";
import { parsePrefsRules } from "@/lib/prefs-rules";
import type { Alert, Prefs } from "@/lib/types";

const matches = getDemoMatches();
const squad = [...new Set(matches.flatMap((m) => allPlayers(m.match.info.players)))];
const teamsOf = playerTeams(matches.map((m) => m.match.info.players));
const final = getDemoMatch("ipl2019-final")!;

const csk = PROFILES.find((p) => p.id === "csk-office")!.prefs;
const mi = PROFILES.find((p) => p.id === "mi-hostel")!.prefs;
const neutral = PROFILES.find((p) => p.id === "neutral-thrillers")!.prefs;

/** Template copy for the ping a fan gets at a given over in the final's chase. */
function alertAt(prefs: Prefs, overs: string): { alert: Alert; reasons: string[] } {
  const run = runMatch(final.match, final.states, prefs);
  const ping = run.decision.pings.find((p) => p.innings === 2 && p.overs === overs);
  if (!ping) throw new Error(`no ping at ${overs} for ${JSON.stringify(prefs)}`);
  const input = buildAlertInput(final.match.info, final.states[ping.ballIdx], run.tensions[ping.ballIdx], ping, run.prefs);
  return { alert: templateAlert(input), reasons: ping.reasons };
}

describe("display names", () => {
  it("maps every player in both demo matches to a full name", () => {
    for (const p of squad) expect(displayName(p), p).not.toBe("");
    expect(displayName("RG Sharma")).toBe("Rohit Sharma");
    expect(displayName("SR Watson")).toBe("Shane Watson");
    expect(displayName("JJ Bumrah")).toBe("Jasprit Bumrah");
    // every demo player has an entry
    const missing = squad.filter((p) => displayName(p) === p && !["MS Dhoni", "Ishan Kishan", "Harbhajan Singh", "Imran Tahir"].includes(p));
    expect(missing).toEqual([]);
  });
  it("falls back to the Cricsheet name exactly when unknown", () => {
    expect(displayName("XY Unknown")).toBe("XY Unknown");
  });
});

describe("name matching (what fans type)", () => {
  it.each([
    ["Rohit", "RG Sharma"],
    ["Hitman", "RG Sharma"],
    ["Sharma", "RG Sharma"],
    ["Rohit Sharma", "RG Sharma"],
    ["Dhoni", "MS Dhoni"],
    ["Mahi", "MS Dhoni"],
    ["MSD", "MS Dhoni"],
    ["Watson", "SR Watson"],
    ["Bumrah", "JJ Bumrah"],
    ["Faf", "F du Plessis"],
    ["du Plessis", "F du Plessis"],
  ])("%s -> %s", (typed, expected) => {
    expect(matchPlayer(typed, squad, teamsOf).player).toBe(expected);
  });

  it("uses the favourite team to settle an ambiguous surname", () => {
    // Rahul Chahar (MI) and Deepak Chahar (CSK) both played in the final
    expect(matchPlayer("Chahar", squad, teamsOf, null).options.sort()).toEqual(["DL Chahar", "RD Chahar"]);
    expect(matchPlayer("Chahar", squad, teamsOf, "Mumbai Indians").player).toBe("RD Chahar");
    expect(matchPlayer("Chahar", squad, teamsOf, "Chennai Super Kings").player).toBe("DL Chahar");
  });

  it("asks (returns options) when the favourite team doesn't settle it", () => {
    // both Pandyas play for MI
    const m = matchPlayer("Pandya", squad, teamsOf, "Mumbai Indians");
    expect(m.player).toBeNull();
    expect(m.options.sort()).toEqual(["HH Pandya", "KH Pandya"]);
  });

  it("finds nicknames in free text, offline", () => {
    const found = findPlayersInText("Hitman aur MSD jab aaye toh batao", squad, teamsOf);
    expect(found.players.sort()).toEqual(["MS Dhoni", "RG Sharma"]);
    const p = parsePrefsRules("MI fan, ping me when Hitman bats or Pandya bowls", squad, teamsOf);
    expect(p.favouritePlayers).toEqual(["RG Sharma"]);
    expect(findPlayersInText("MI fan, ping me when Hitman bats or Pandya bowls", squad, teamsOf, "Mumbai Indians").ambiguous[0].options.sort()).toEqual([
      "HH Pandya",
      "KH Pandya",
    ]);
  });
});

describe("pings worded from the fan's side", () => {
  it("chasing fan (CSK, 25 off 15 in the final)", () => {
    const en = alertAt(csk, "17.3").alert;
    expect(en.body).toContain("CSK need 25 off 15");
    expect(en.whyNow).toContain("CSK win chance");
    const hi = alertAt({ ...csk, language: "hinglish" }, "17.3").alert;
    expect(hi.body).toContain("CSK ko 25 chahiye 15 balls mein");
  });

  it("defending fan (MI, same moment)", () => {
    const en = alertAt({ ...mi, language: "en" }, "17.3").alert;
    expect(en.body).toContain("MI must defend 25 off the last 15");
    expect(en.body).not.toContain("CSK need");
    expect(en.whyNow).toContain("MI win chance");
    const hi = alertAt(mi, "17.3").alert;
    expect(hi.body).toContain("MI ko bas 25 runs bachane hain 15 balls mein");
    expect(hi.body).not.toContain("CSK ko");
  });

  it("neutral fan keeps neutral wording", () => {
    const { alert } = alertAt(neutral, "19.0");
    expect(alert.body).toContain("CSK need 9 off 6");
    expect(alert.body).not.toMatch(/must defend|bachane/);
  });

  it("'Why now' shows the fan's own team's win chance first", () => {
    expect(alertAt({ ...mi, language: "en" }, "17.3").reasons.find((r) => r.startsWith("Win chance:"))).toMatch(/^Win chance: MI \d+% · CSK/);
    expect(alertAt(csk, "17.3").reasons.find((r) => r.startsWith("Win chance:"))).toMatch(/^Win chance: CSK \d+% · MI/);
  });

  it("hands the AI the fan-side sentence and rejects AI copy written from the other side", () => {
    const run = runMatch(final.match, final.states, mi);
    const ping = run.decision.pings.find((p) => p.overs === "17.3")!;
    const input = buildAlertInput(final.match.info, final.states[ping.ballIdx], run.tensions[ping.ballIdx], ping, run.prefs);
    expect(input.situationLine).toBe("MI ko bas 25 runs bachane hain 15 balls mein.");
    const ai = (body: string) => ({ title: "Abhi TV on karo", body, whyNow: "Match tight hai" });
    expect(writtenFromFansSide(ai("CSK ko 25 chahiye 15 balls mein."), input)).toBe(false);
    expect(writtenFromFansSide(ai("CSK need 25 off 15."), input)).toBe(false);
    expect(writtenFromFansSide(ai("MI ko bas 25 runs bachane hain 15 balls mein. Shane Watson set hai."), input)).toBe(true);
    // a neutral fan may read it from the chasing side
    const nRun = runMatch(final.match, final.states, neutral);
    const nPing = nRun.decision.pings.find((p) => p.overs === "17.3")!;
    const nInput = buildAlertInput(final.match.info, final.states[nPing.ballIdx], nRun.tensions[nPing.ballIdx], nPing, nRun.prefs);
    expect(writtenFromFansSide(ai("CSK need 25 off 15."), nInput)).toBe(true);
    // full names only
    expect(usesFullNames(ai("Watson 68 pe set hai."), input)).toBe(false);
    expect(usesFullNames({ ...ai("MI ko bas 25 runs bachane hain."), title: "Bumrah aa gaya!" }, input)).toBe(false);
    expect(usesFullNames(ai("Shane Watson 68 pe set hai."), input)).toBe(true);
  });

  it("uses full player names in pings", () => {
    expect(alertAt(csk, "17.3").alert.body).toContain("Shane Watson");
    expect(alertAt(csk, "10.3").alert.title).toContain("MS Dhoni");
  });
});

describe("milestones only for the fan's own players", () => {
  it("an MI fan who picked Rohit never gets a milestone ping about anyone else", () => {
    for (const modes of [["milestones"], ["milestones", "player-moments", "close-finish"], ["player-moments"]] as Prefs["modes"][]) {
      for (const sensitivity of ["low", "medium", "high"] as const) {
        const prefs: Prefs = { favouriteTeam: "MI", favouritePlayers: ["Rohit"], modes, sensitivity, language: "hinglish" };
        for (const dm of matches) {
          const run = runMatch(dm.match, dm.states, prefs);
          for (const p of run.decision.pings) {
            if (p.trigger?.type === "MILESTONE") expect(p.trigger.player).toBe("RG Sharma");
          }
          // and the copy never headlines another batter's milestone
          for (const p of run.decision.pings) {
            const input = buildAlertInput(dm.match.info, dm.states[p.ballIdx], run.tensions[p.ballIdx], p, run.prefs);
            expect(templateAlert(input).title).not.toMatch(/ke kareeb|closing in on/);
          }
        }
      }
    }
  });

  it("a fan with no players and '50s & 100s' on still hears about Watson", () => {
    const prefs: Prefs = { favouriteTeam: null, favouritePlayers: [], modes: ["milestones"], sensitivity: "medium", language: "en" };
    const run = runMatch(final.match, final.states, prefs);
    expect(run.decision.pings.some((p) => p.trigger?.type === "MILESTONE" && p.trigger.player === "SR Watson")).toBe(true);
  });
});
