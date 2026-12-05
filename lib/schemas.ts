import * as z from "zod/v4";

export const MODES = ["close-finish", "team-in-trouble", "player-moments", "milestones", "collapse", "hat-trick"] as const;

/** Shape requested from the model (kept simple so it works as a structured-output schema). */
export const PrefsOutput = z.object({
  favouriteTeam: z.string().nullable(),
  favouritePlayers: z.array(z.string()),
  modes: z.array(z.enum(MODES)),
  sensitivity: z.enum(["low", "medium", "high"]),
  language: z.enum(["en", "hinglish"]),
});

/** Stricter validation applied after the call. */
export const PrefsSchema = PrefsOutput.extend({
  favouriteTeam: z.string().trim().min(1).max(60).nullable(),
  favouritePlayers: z.array(z.string().trim().min(1).max(40)).max(5),
  modes: z.array(z.enum(MODES)).max(6),
});

export const AlertOutput = z.object({
  title: z.string(),
  body: z.string(),
  whyNow: z.string(),
});

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const maxWords = (n: number) => z.string().trim().min(1).refine((s) => words(s) <= n, `at most ${n} words`);

export const AlertSchema = z.object({
  title: maxWords(6),
  body: maxWords(22),
  whyNow: maxWords(15),
});

/** Request bodies for the API routes. */
export const ParsePrefsRequest = z.object({ text: z.string().trim().min(1).max(500) });

export const WriteAlertRequest = z.object({
  matchId: z.string().max(40),
  ballIdx: z.number().int().min(0).max(1000),
  kind: z.enum(["switch-on", "relax"]),
  prefs: PrefsSchema,
});
