import finalRaw from "@/data/matches/ipl2019-final-mi-v-csk.json";
import oneSidedRaw from "@/data/matches/ipl2019-csk-v-dc.json";
import { parseCricsheet, type CricsheetMatch } from "./cricsheet";
import { buildStates } from "./state";
import type { MatchState, ParsedMatch } from "./types";

export interface DemoMatch {
  id: string;
  label: string;
  blurb: string;
  match: ParsedMatch;
  states: MatchState[];
}

const DEFS = [
  {
    id: "ipl2019-final",
    raw: finalRaw,
    label: "IPL 2019 Final · MI vs CSK",
    blurb: "Hyderabad, 12 May 2019. Decided on the last ball.",
  },
  {
    id: "ipl2019-csk-dc",
    raw: oneSidedRaw,
    label: "IPL 2019 · CSK vs DC",
    blurb: "Chennai, 1 May 2019. A one-sided game.",
  },
] as const;

let cache: DemoMatch[] | null = null;

export function getDemoMatches(): DemoMatch[] {
  if (!cache) {
    cache = DEFS.map((d) => {
      const match = parseCricsheet(d.raw as unknown as CricsheetMatch, d.id);
      return { id: d.id, label: d.label, blurb: d.blurb, match, states: buildStates(match) };
    });
  }
  return cache;
}

export function getDemoMatch(id: string): DemoMatch | undefined {
  return getDemoMatches().find((m) => m.id === id);
}
