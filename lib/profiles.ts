import type { Prefs } from "./types";

export interface Profile {
  id: string;
  name: string;
  /** what the fan typed */
  text: string;
  prefs: Prefs;
}

/** Three preset fans used for the demo and for precomputing alerts. Teams/players use Cricsheet names. */
export const PROFILES: Profile[] = [
  {
    id: "csk-office",
    name: "CSK fan at the office",
    text: "Only ping me if CSK are in trouble or Dhoni comes out to bat. I'm in office so not too often.",
    prefs: {
      favouriteTeam: "Chennai Super Kings",
      favouritePlayers: ["MS Dhoni"],
      modes: ["team-in-trouble", "close-finish", "player-moments"],
      sensitivity: "low",
      language: "en",
    },
  },
  {
    id: "mi-hostel",
    name: "MI fan in the hostel",
    text: "Mumbai fan yaar. Batao jab Bumrah bowling pe aaye ya match last overs mein tight ho. Exams hai, kam ping karna.",
    prefs: {
      favouriteTeam: "Mumbai Indians",
      favouritePlayers: ["JJ Bumrah"],
      modes: ["close-finish", "player-moments", "collapse"],
      sensitivity: "medium",
      language: "hinglish",
    },
  },
  {
    id: "neutral-thrillers",
    name: "Neutral, thrillers only",
    text: "I don't support anyone. Wake me up only for a proper last-over finish or a hat-trick.",
    prefs: {
      favouriteTeam: null,
      favouritePlayers: [],
      modes: ["close-finish", "hat-trick"],
      sensitivity: "low",
      language: "en",
    },
  },
];

export const DEFAULT_PREFS: Prefs = {
  favouriteTeam: null,
  favouritePlayers: [],
  modes: ["close-finish", "team-in-trouble"],
  sensitivity: "medium",
  language: "en",
};
