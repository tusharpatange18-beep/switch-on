/**
 * Keyword-based preference parser. Used when the AI call is unavailable (no API key, error,
 * invalid JSON), so onboarding still produces sensible, editable chips.
 */
import type { Mode, Prefs } from "./types";
import { DEFAULT_PREFS } from "./profiles";
import { FIRST_NAMES, displayName } from "./players";

const TEAMS: [RegExp, string][] = [
  [/\b(csk|chennai|super kings|yellove)\b/i, "Chennai Super Kings"],
  [/\b(mi|mumbai|paltan)\b/i, "Mumbai Indians"],
  [/\b(dc|delhi)\b/i, "Delhi Capitals"],
  [/\b(rcb|bangalore|bengaluru)\b/i, "Royal Challengers Bangalore"],
  [/\b(kkr|kolkata)\b/i, "Kolkata Knight Riders"],
  [/\b(srh|hyderabad|sunrisers)\b/i, "Sunrisers Hyderabad"],
  [/\b(rr|rajasthan)\b/i, "Rajasthan Royals"],
  [/\b(kxip|pbks|punjab)\b/i, "Kings XI Punjab"],
];

const HINGLISH = /\b(yaar|batao|bata|jab|mein|karna|karo|hai|hain|nahi|kam|bhai|agar|mujhe|sirf|aaye|aayega|wala|ho)\b/i;

export function parsePrefsRules(text: string, squad: string[]): Prefs {
  const t = text.toLowerCase();
  const prefs: Prefs = { ...DEFAULT_PREFS, favouritePlayers: [], modes: [] };

  // the first team mentioned is the favourite
  let firstAt = Infinity;
  for (const [re, team] of TEAMS) {
    const m = re.exec(text);
    if (m && m.index < firstAt) {
      firstAt = m.index;
      prefs.favouriteTeam = team;
    }
  }

  const words = t.match(/[a-z]+/g) ?? [];
  const players = new Set<string>();
  for (const w of words) {
    if (w.length < 3) continue;
    const alias = FIRST_NAMES[w];
    if (alias) {
      players.add(displayName(alias));
      continue;
    }
    const hit = squad.find((p) => p.toLowerCase().split(" ").at(-1) === w);
    if (hit) players.add(displayName(hit));
  }
  prefs.favouritePlayers = [...players].slice(0, 5);

  const modes = new Set<Mode>();
  if (/close|tight|last over|thriller|finish|nail|final over|edge/.test(t)) modes.add("close-finish");
  if (/trouble|pressure|losing|lose|struggl|in danger|haar|fas/.test(t)) modes.add("team-in-trouble");
  if (/fifty|50|century|hundred|100|milestone/.test(t)) modes.add("milestones");
  if (/collapse|wickets fall|quick wickets|wicket/.test(t)) modes.add("collapse");
  if (/hat-?trick/.test(t)) modes.add("hat-trick");
  if (prefs.favouritePlayers.length) modes.add("player-moments");
  if (prefs.favouriteTeam && modes.size === 0) modes.add("team-in-trouble");
  if (modes.size === 0 || (!modes.has("close-finish") && !modes.has("player-moments") && !modes.has("milestones"))) modes.add("close-finish");
  prefs.modes = [...modes];

  if (/office|exam|meeting|work|class|lecture|not too often|rarely|only (the )?big|kam|busy|sleep/.test(t)) prefs.sensitivity = "low";
  else if (/everything|all the|every|don'?t mind|a lot|often/.test(t)) prefs.sensitivity = "high";
  else prefs.sensitivity = "medium";

  prefs.language = HINGLISH.test(t) || /hinglish|hindi/.test(t) ? "hinglish" : "en";
  return prefs;
}
