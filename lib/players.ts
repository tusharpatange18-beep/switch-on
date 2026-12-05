/**
 * Cricsheet uses initials ("MS Dhoni", "RG Sharma"). Fans type "Dhoni", "Rohit", "Bumrah".
 * Resolve free text to Cricsheet names from the match's own squad lists.
 */
export const FIRST_NAMES: Record<string, string> = {
  rohit: "RG Sharma",
  hardik: "HH Pandya",
  krunal: "KH Pandya",
  jasprit: "JJ Bumrah",
  mahi: "MS Dhoni",
  msd: "MS Dhoni",
  thala: "MS Dhoni",
  jaddu: "RA Jadeja",
  ravindra: "RA Jadeja",
  shane: "SR Watson",
  faf: "F du Plessis",
  suresh: "SK Raina",
  ambati: "AT Rayudu",
  lasith: "SL Malinga",
  kieron: "KA Pollard",
  quinton: "Q de Kock",
  rishabh: "RR Pant",
  shreyas: "SS Iyer",
  shikhar: "S Dhawan",
  bhajji: "Harbhajan Singh",
  harbhajan: "Harbhajan Singh",
  bravo: "DJ Bravo",
  tahir: "Imran Tahir",
  ishan: "Ishan Kishan",
  surya: "SA Yadav",
};

export function allPlayers(players: Record<string, string[]>): string[] {
  return [...new Set(Object.values(players).flat())];
}

export function resolvePlayer(input: string, squad: string[]): string | null {
  const q = input.trim().toLowerCase().replace(/\s+/g, " ");
  if (!q) return null;
  const exact = squad.find((p) => p.toLowerCase() === q);
  if (exact) return exact;
  const alias = FIRST_NAMES[q];
  if (alias && squad.includes(alias)) return alias;
  // surname (last word) match, e.g. "dhoni" -> "MS Dhoni", "du plessis" -> "F du Plessis"
  const bySurname = squad.filter((p) => p.toLowerCase().endsWith(" " + q) || p.toLowerCase() === q);
  if (bySurname.length === 1) return bySurname[0];
  const lastWord = q.split(" ").at(-1)!;
  const byLast = squad.filter((p) => p.toLowerCase().split(" ").at(-1) === lastWord);
  if (byLast.length === 1) return byLast[0];
  return null;
}

/** Display name: drop initials ("MS Dhoni" -> "Dhoni", "F du Plessis" -> "du Plessis"). */
export function displayName(name: string): string {
  const parts = name.split(" ");
  if (parts.length > 1 && /^[A-Z]{1,3}$/.test(parts[0])) return parts.slice(1).join(" ");
  return name;
}
