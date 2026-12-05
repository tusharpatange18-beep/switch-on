import { describe, expect, it } from "vitest";
import { getDemoMatch } from "@/lib/matches";
import { runMatch } from "@/lib/pipeline";
import { PROFILES } from "@/lib/profiles";
import { buildAlertInput, copyProblems, ctaFamilies, templateAlert } from "@/lib/alerts";
import { turningPoints } from "@/lib/recap";
import type { Prefs } from "@/lib/types";

const final = getDemoMatch("ipl2019-final")!;
const oneSided = getDemoMatch("ipl2019-csk-dc")!;
const profile = (id: string) => PROFILES.find((p) => p.id === id)!.prefs;

/** AlertInput for the CSK office fan's ping at a given over of the final's chase. */
function inputAt(overs: string, prefs: Prefs = profile("csk-office")) {
  const run = runMatch(final.match, final.states, prefs);
  const ping = run.decision.pings.find((p) => p.innings === 2 && p.overs === overs)!;
  return buildAlertInput(final.match.info, final.states[ping.ballIdx], run.tensions[ping.ballIdx], ping, run.prefs);
}

describe("AI copy checks", () => {
  it("knows what just happened (keyMoment)", () => {
    expect(inputAt("12.5").keyMoment).toBe("MS Dhoni run out");
    expect(inputAt("10.3").keyMoment).toBe("MS Dhoni walks out to bat");
  });

  it("rejects a title that is cut off or the wrong length", () => {
    const i = inputAt("15.5");
    expect(copyProblems({ title: "Shane Watson is hitting", body: "Shane Watson is on 54. CSK need 43 off 25.", whyNow: "x" }, i)).toContainEqual(
      expect.stringMatching(/cut off/),
    );
    expect(copyProblems({ title: "Shane Watson goes big with", body: "Shane Watson is on 54. CSK need 43 off 25.", whyNow: "x" }, i)).toContainEqual(
      expect.stringMatching(/cut off/),
    );
    expect(copyProblems({ title: "Go!", body: "CSK need 43 off 25.", whyNow: "x" }, i)).toContainEqual(expect.stringMatching(/1 words/));
    expect(copyProblems({ title: "Shane Watson is cutting loose!", body: "Shane Watson is on 54. CSK need 43 off 25.", whyNow: "x" }, i)).toEqual([]);
  });

  it("rejects a title and body about different moments", () => {
    const i = inputAt("12.5"); // MS Dhoni run out on this ball
    const p = copyProblems({ title: "Shane Watson is still there", body: "MS Dhoni is gone. CSK need 68 off 43.", whyNow: "x" }, i);
    expect(p.join(" ")).toMatch(/title is about Shane Watson but the body is about MS Dhoni/);
    expect(p.join(" ")).toMatch(/MS Dhoni was just dismissed/);
    expect(copyProblems({ title: "MS Dhoni run out!", body: "Disaster for CSK. CSK need 68 off 43.", whyNow: "x" }, i)).toEqual([]);
  });

  it("rejects a call to action an earlier ping already used, in either language", () => {
    expect(ctaFamilies({ title: "Abhi TV on karo", body: "", whyNow: "" })).toEqual(["tv"]);
    expect(ctaFamilies({ title: "x", body: "Turn on the TV now.", whyNow: "" })).toEqual(["tv"]);
    const i = inputAt("17.3");
    const earlier = [{ title: "MS Dhoni walks out", body: "CSK need 77 off 57. Turn on the TV now!", whyNow: "x" }];
    const again = { title: "25 off 15, game on", body: "CSK need 25 off 15. Get the TV on!", whyNow: "x" };
    expect(copyProblems(again, i, earlier)).toContainEqual(expect.stringMatching(/repeats an earlier call to action \(tv\)/));
    expect(copyProblems({ ...again, body: "CSK need 25 off 15. Shane Watson is on 68." }, i, earlier)).toEqual([]);
  });

  it("the template copy for every preset ping passes the same-moment and title checks", () => {
    for (const dm of [final, oneSided]) {
      for (const p of PROFILES) {
        for (const language of ["en", "hinglish"] as const) {
          const run = runMatch(dm.match, dm.states, { ...p.prefs, language });
          for (const ping of run.decision.pings) {
            const input = buildAlertInput(dm.match.info, dm.states[ping.ballIdx], run.tensions[ping.ballIdx], ping, run.prefs);
            const t = templateAlert(input);
            expect(copyProblems(t, input).filter((x) => !/words/.test(x)), `${t.title} | ${t.body}`).toEqual([]);
          }
        }
      }
    }
  });
});

describe("recap: missed vs deliberately skipped", () => {
  const recap = (dm: typeof final, prefs: Prefs) => {
    const run = runMatch(dm.match, dm.states, prefs);
    return turningPoints(dm.states, run.tensions, run.decision.pings, 3, { personal: run.decision.personal, threshold: run.decision.threshold });
  };

  it("never calls a swing in the one-sided match 'missed' when it stayed below the fan's threshold", () => {
    for (const p of PROFILES) {
      const tp = recap(oneSided, p.prefs);
      expect(tp.length).toBeGreaterThan(0);
      expect(tp.filter((t) => t.status === "missed")).toEqual([]);
    }
    // the MI hostel fan used to read "caught 1 of 3": now the other two are skips
    const mi = recap(oneSided, profile("mi-hostel"));
    expect(mi.map((t) => t.status)).toEqual(["skipped", "skipped", "caught"]);
  });

  it("marks a swing after 'you can relax' as skipped because the match was decided", () => {
    const run = runMatch(oneSided.match, oneSided.states, profile("mi-hostel"));
    const relax = run.decision.pings.find((p) => p.kind === "relax")!;
    // a ping list that stops at the relax message: anything later is a deliberate skip
    const tp = turningPoints(oneSided.states, run.tensions, [relax], 10, { personal: run.decision.personal.map(() => 0), threshold: 62 });
    for (const t of tp.filter((x) => x.ballIdx > relax.ballIdx)) expect(t).toMatchObject({ status: "skipped", skipReason: "decided" });
  });

  it("counts a swing as missed only when it crossed the fan's threshold and nobody pinged", () => {
    const run = runMatch(final.match, final.states, profile("neutral-thrillers"));
    const loud = run.decision.personal.map(() => 100);
    const tp = turningPoints(final.states, run.tensions, [], 3, { personal: loud, threshold: 72 });
    expect(tp.every((t) => t.status === "missed")).toBe(true);
    const quiet = turningPoints(final.states, run.tensions, [], 3, { personal: loud.map(() => 10), threshold: 72 });
    expect(quiet.every((t) => t.status === "skipped")).toBe(true);
  });

  it("all three final-match turning points are still caught by the CSK and MI presets", () => {
    for (const id of ["csk-office", "mi-hostel"]) expect(recap(final, profile(id)).every((t) => t.status === "caught")).toBe(true);
  });
});

describe("recap: what counts as 'already decided'", () => {
  it("labels the 84/7 swing in the one-sided match as decided, but never the final's last-over finish", () => {
    const neutral = profile("neutral-thrillers");
    const quiet = (dm: typeof final) => {
      const run = runMatch(dm.match, dm.states, neutral);
      return turningPoints(dm.states, run.tensions, [], 3, { personal: run.decision.personal.map(() => 0), threshold: 72 });
    };
    expect(quiet(oneSided).find((t) => t.overs === "11.4")).toMatchObject({ status: "skipped", skipReason: "decided" });
    for (const t of quiet(final)) expect(t.skipReason, t.overs).toBe("quiet");
  });
});
