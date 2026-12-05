import { describe, expect, it } from "vitest";
import { getDemoMatch, getDemoMatches } from "@/lib/matches";
import { runMatch } from "@/lib/pipeline";
import { PROFILES } from "@/lib/profiles";
import { buildAlertInput, numbersAreGrounded, templateAlert } from "@/lib/alerts";
import { AlertSchema, PrefsSchema } from "@/lib/schemas";
import { parsePrefsRules } from "@/lib/prefs-rules";
import { allPlayers } from "@/lib/players";
import { resolveAlert } from "@/lib/alert-service";

const squad = getDemoMatches().flatMap((m) => allPlayers(m.match.info.players));

describe("template alerts (no API key path)", () => {
  it("are valid, within word limits and only use numbers from the input, for every ping", () => {
    for (const dm of getDemoMatches()) {
      for (const p of PROFILES) {
        for (const language of ["en", "hinglish"] as const) {
          const run = runMatch(dm.match, dm.states, { ...p.prefs, language });
          for (const ping of run.decision.pings) {
            const input = buildAlertInput(dm.match.info, dm.states[ping.ballIdx], run.tensions[ping.ballIdx], ping, run.prefs);
            const a = templateAlert(input);
            expect(AlertSchema.safeParse(a).success, `${a.title} | ${a.body} | ${a.whyNow}`).toBe(true);
            expect(numbersAreGrounded(a, input), `${a.body} / ${a.whyNow}`).toBe(true);
          }
        }
      }
    }
  });

  it("writes the last-over ping with the real numbers", () => {
    const dm = getDemoMatch("ipl2019-final")!;
    const run = runMatch(dm.match, dm.states, PROFILES[2].prefs);
    const ping = run.decision.pings.find((x) => x.trigger?.type === "LAST_OVER")!;
    const a = templateAlert(buildAlertInput(dm.match.info, dm.states[ping.ballIdx], run.tensions[ping.ballIdx], ping, run.prefs));
    expect(a.body).toContain("CSK need 9 off 6");
    expect(a.body).toContain("Watson");
  });
});

describe("grounding guard", () => {
  it("rejects an alert that mentions a number not in the input", () => {
    const dm = getDemoMatch("ipl2019-final")!;
    const run = runMatch(dm.match, dm.states, PROFILES[2].prefs);
    const ping = run.decision.pings[0];
    const input = buildAlertInput(dm.match.info, dm.states[ping.ballIdx], run.tensions[ping.ballIdx], ping, run.prefs);
    expect(numbersAreGrounded({ title: "Switch on", body: "CSK need 25 off 15", whyNow: "close" }, input)).toBe(true);
    expect(numbersAreGrounded({ title: "Switch on", body: "Watson has hit 9 sixes", whyNow: "close" }, input)).toBe(false);
  });
});

describe("resolveAlert without an API key", () => {
  it("falls back to a template", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    const dm = getDemoMatch("ipl2019-final")!;
    const prefs = PROFILES[0].prefs;
    const run = runMatch(dm.match, dm.states, prefs);
    const ping = run.decision.pings[0];
    const a = await resolveAlert(dm.id, ping.ballIdx, ping.kind, run.prefs);
    expect(a).not.toBeNull();
    expect(["template", "cache"]).toContain(a!.source);
  });
  it("returns null for a ping that does not exist", async () => {
    expect(await resolveAlert("ipl2019-final", 3, "switch-on", PROFILES[0].prefs)).toBeNull();
  });
});

describe("rule-based preference parser", () => {
  it("parses the office CSK fan example", () => {
    const p = parsePrefsRules("only ping me if CSK are in trouble or Dhoni comes out to bat, I'm in office so not too often", squad);
    expect(PrefsSchema.safeParse(p).success).toBe(true);
    expect(p.favouriteTeam).toBe("Chennai Super Kings");
    expect(p.favouritePlayers).toEqual(["MS Dhoni"]); // Cricsheet name; shown as "MS Dhoni" in the UI
    expect(p.modes).toEqual(expect.arrayContaining(["team-in-trouble", "player-moments"]));
    expect(p.sensitivity).toBe("low");
    expect(p.language).toBe("en");
  });
  it("detects Hinglish and first names", () => {
    const p = parsePrefsRules("Mumbai fan yaar, batao jab Rohit ya Bumrah aaye, last over thriller ho toh", squad);
    expect(p.favouriteTeam).toBe("Mumbai Indians");
    expect(p.favouritePlayers).toEqual(expect.arrayContaining(["RG Sharma", "JJ Bumrah"]));
    expect(p.modes).toContain("close-finish");
    expect(p.language).toBe("hinglish");
  });
});
