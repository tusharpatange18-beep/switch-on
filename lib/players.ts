/**
 * Player names.
 *
 * Cricsheet uses short names ("RG Sharma", "SR Watson"). The UI shows full display names
 * ("Rohit Sharma", "Shane Watson"), and fans type anything from "Rohit" to "Hitman".
 * Internally prefs and triggers always carry the Cricsheet name; only the UI and alert copy use display names.
 */

/** Cricsheet name -> display name, for every player in the two demo matches. */
export const DISPLAY_NAMES: Record<string, string> = {
  // Mumbai Indians (IPL 2019 final)
  "Q de Kock": "Quinton de Kock",
  "RG Sharma": "Rohit Sharma",
  "SA Yadav": "Suryakumar Yadav",
  "Ishan Kishan": "Ishan Kishan",
  "KH Pandya": "Krunal Pandya",
  "KA Pollard": "Kieron Pollard",
  "HH Pandya": "Hardik Pandya",
  "RD Chahar": "Rahul Chahar",
  "MJ McClenaghan": "Mitchell McClenaghan",
  "JJ Bumrah": "Jasprit Bumrah",
  "SL Malinga": "Lasith Malinga",
  // Chennai Super Kings (both matches)
  "F du Plessis": "Faf du Plessis",
  "SR Watson": "Shane Watson",
  "SK Raina": "Suresh Raina",
  "AT Rayudu": "Ambati Rayudu",
  "MS Dhoni": "MS Dhoni",
  "DJ Bravo": "Dwayne Bravo",
  "RA Jadeja": "Ravindra Jadeja",
  "SN Thakur": "Shardul Thakur",
  "DL Chahar": "Deepak Chahar",
  "Harbhajan Singh": "Harbhajan Singh",
  "Imran Tahir": "Imran Tahir",
  "KM Jadhav": "Kedar Jadhav",
  // Delhi Capitals (CSK vs DC, 1 May 2019)
  "PP Shaw": "Prithvi Shaw",
  "S Dhawan": "Shikhar Dhawan",
  "SS Iyer": "Shreyas Iyer",
  "RR Pant": "Rishabh Pant",
  "CA Ingram": "Colin Ingram",
  "AR Patel": "Axar Patel",
  "SE Rutherford": "Sherfane Rutherford",
  "CH Morris": "Chris Morris",
  "J Suchith": "Jagadeesha Suchith",
  "A Mishra": "Amit Mishra",
  "TA Boult": "Trent Boult",
};

/** Nicknames fans actually use (lower-case) -> Cricsheet name. */
export const NICKNAMES: Record<string, string> = {
  hitman: "RG Sharma",
  ro: "RG Sharma",
  mahi: "MS Dhoni",
  msd: "MS Dhoni",
  thala: "MS Dhoni",
  "captain cool": "MS Dhoni",
  jaddu: "RA Jadeja",
  "sir jadeja": "RA Jadeja",
  bhajji: "Harbhajan Singh",
  bhaji: "Harbhajan Singh",
  polly: "KA Pollard",
  jassi: "JJ Bumrah",
  watto: "SR Watson",
  "chinna thala": "SK Raina",
  "mr ipl": "SK Raina",
  gabbar: "S Dhawan",
  kungfu: "HH Pandya",
  "kung fu pandya": "HH Pandya",
  qdk: "Q de Kock",
  sky: "SA Yadav",
  surya: "SA Yadav",
  mali: "SL Malinga",
  shardul: "SN Thakur",
};

/** Display name for a Cricsheet name; unknown names are shown exactly as Cricsheet has them. */
export function displayName(name: string): string {
  return DISPLAY_NAMES[name] ?? name;
}

export function allPlayers(players: Record<string, string[]>): string[] {
  return [...new Set(Object.values(players).flat())];
}

/** Cricsheet name -> teams they played for, across the given squad lists. */
export function playerTeams(squads: Record<string, string[]>[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const sq of squads) {
    for (const [team, players] of Object.entries(sq)) {
      for (const p of players) out[p] = [...new Set([...(out[p] ?? []), team])];
    }
  }
  return out;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Every lower-case way a fan might refer to this player. */
export function aliasesFor(cricsheet: string): string[] {
  const full = displayName(cricsheet);
  const words = norm(full).split(" ");
  const a = new Set<string>([norm(cricsheet), norm(full)]);
  // first name ("rohit"), unless it is just initials ("ms")
  if (words.length > 1 && words[0].length > 2) a.add(words[0]);
  // surname, possibly multi-word ("du plessis", "de kock") and its last word ("plessis", "kock")
  if (words.length > 1) {
    a.add(words.slice(1).join(" "));
    a.add(words[words.length - 1]);
  }
  for (const [nick, p] of Object.entries(NICKNAMES)) if (p === cricsheet) a.add(nick);
  return [...a].filter((x) => x.length >= 2);
}

export interface PlayerMatch {
  input: string;
  /** Cricsheet name when exactly one player fits */
  player: string | null;
  /** all players that fit, when more than one does (fan should pick) */
  options: string[];
}

/**
 * Match what a fan typed ("Rohit", "Hitman", "Sharma", "Rohit Sharma", "MSD") to a Cricsheet name.
 * If several players fit, prefer the one from the fan's favourite team; if that still leaves several,
 * return them as `options` so the UI can ask with chips.
 */
export function matchPlayer(
  input: string,
  squad: string[],
  teamsOf: Record<string, string[]> = {},
  favouriteTeam: string | null = null,
): PlayerMatch {
  const q = norm(input);
  if (!q) return { input, player: null, options: [] };
  squad = [...new Set(squad)]; // a player in both demo matches must count once
  const exact = squad.filter((p) => norm(p) === q || norm(displayName(p)) === q);
  let hits = exact.length ? exact : squad.filter((p) => aliasesFor(p).includes(q));
  if (hits.length > 1 && favouriteTeam) {
    const mine = hits.filter((p) => (teamsOf[p] ?? []).includes(favouriteTeam));
    if (mine.length >= 1) hits = mine;
  }
  if (hits.length === 1) return { input, player: hits[0], options: [] };
  return { input, player: null, options: hits };
}

/**
 * Find player mentions in free text (offline fallback parser). Tries 3-, 2- then 1-word phrases
 * so "rohit sharma" wins over "rohit" + "sharma".
 */
export function findPlayersInText(
  text: string,
  squad: string[],
  teamsOf: Record<string, string[]> = {},
  favouriteTeam: string | null = null,
): { players: string[]; ambiguous: PlayerMatch[] } {
  const words = norm(text).split(" ").filter(Boolean);
  const players = new Set<string>();
  const ambiguous: PlayerMatch[] = [];
  let i = 0;
  while (i < words.length) {
    let consumed = 1;
    for (const n of [3, 2, 1]) {
      if (i + n > words.length) continue;
      const phrase = words.slice(i, i + n).join(" ");
      if (n === 1 && phrase.length < 3) continue;
      const m = matchPlayer(phrase, squad, teamsOf, favouriteTeam);
      if (m.player) {
        players.add(m.player);
        consumed = n;
        break;
      }
      if (m.options.length > 1) {
        if (!ambiguous.some((a) => a.input === phrase)) ambiguous.push(m);
        consumed = n;
        break;
      }
    }
    i += consumed;
  }
  return { players: [...players], ambiguous: ambiguous.filter((a) => !a.options.some((o) => players.has(o))) };
}
