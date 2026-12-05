const SHORT: Record<string, string> = {
  "Mumbai Indians": "MI",
  "Chennai Super Kings": "CSK",
  "Delhi Capitals": "DC",
  "Delhi Daredevils": "DD",
  "Kolkata Knight Riders": "KKR",
  "Royal Challengers Bangalore": "RCB",
  "Royal Challengers Bengaluru": "RCB",
  "Sunrisers Hyderabad": "SRH",
  "Rajasthan Royals": "RR",
  "Kings XI Punjab": "KXIP",
  "Punjab Kings": "PBKS",
  "Gujarat Titans": "GT",
  "Lucknow Super Giants": "LSG",
};

export function shortName(team: string): string {
  return SHORT[team] ?? team.split(" ").map((w) => w[0]).join("").toUpperCase();
}

/** Accepts "CSK", "chennai", "Chennai Super Kings" and returns the full team name if it is one of `teams`. */
export function resolveTeam(input: string | null | undefined, teams: string[]): string | null {
  if (!input) return null;
  const q = input.trim().toLowerCase();
  if (!q) return null;
  for (const t of teams) {
    if (t.toLowerCase() === q || shortName(t).toLowerCase() === q) return t;
  }
  for (const t of teams) {
    if (t.toLowerCase().includes(q) || q.includes(t.toLowerCase())) return t;
  }
  return null;
}

/** Team colours for UI accents. */
export const TEAM_COLOR: Record<string, string> = {
  MI: "#3b82f6",
  CSK: "#facc15",
  DC: "#60a5fa",
};
