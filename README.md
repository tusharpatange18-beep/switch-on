# Switch On

**Tells a cricket fan *when* to start watching.** It follows a live match ball by ball, works out how tense the game is becoming *for this particular fan*, and sends one well-timed ping, e.g. *"Switch on now 🔥 CSK need 25 off 15. Watson set on 68. Next 3 overs decide it."* The rest of the time it stays silent.

Built for the Dream11 product assignment: *"Build an AI-powered artifact that solves a real problem fans face while following a live sports match."*

---

## The problem

Most Indian cricket fans can't watch a whole 3.5-hour match: office, college, exams, 2 AM overseas games. So they:

- check the score every few minutes,
- get spammed by a score app for every wicket, fifty and big over (**23 alerts** in the IPL 2019 final),
- and still miss the moment the match actually turns.

What they want is one signal: *"now it's worth it."*

## What the prototype does

| Screen | What you see |
| --- | --- |
| **1. Onboarding** | Type *"When should I disturb you?"* in your own words (English or Hinglish). Gemini turns it into editable chips: team, players, what to be pinged for, how often, language. Pick a demo match. |
| **2. Live demo** | A real match replayed as if live. A phone lock screen with a moving clock; pings slide in as notifications, and otherwise *"Switch On is watching for you · quiet"*. Tension graph (calm blue → hot red) with your threshold and ping markers, compact scorecard, play/pause, 1x/10x/50x, restart, and a toggle that shows a **normal score app flooding a second phone**. Tap any ping for **"Why now"**, the tension engine's reasons. |
| **3. Recap** | *"Normal app: 23 alerts. Switch On: 4 pings. You watched 44 min instead of 3h 26m, and still caught every turning point."* The biggest win-chance swings are checked against when you were actually watching, so the claim is computed, not asserted. |

Demo data is **real** ball-by-ball data from [Cricsheet](https://cricsheet.org):

- `data/matches/ipl2019-final-mi-v-csk.json`: IPL 2019 Final, MI vs CSK, 12 May 2019, **MI won by 1 run** (the close one)
- `data/matches/ipl2019-csk-v-dc.json`: IPL 2019, CSK vs DC, 1 May 2019, **CSK won by 80 runs** (the one-sided one: Switch On sends at most 1 ping, then "you can relax")

## How it works

```mermaid
flowchart TD
    A[Cricsheet ball-by-ball JSON<br/>real match, replayed as live] --> B[lib/cricsheet.ts<br/>flat Ball list: legal balls, extras, wickets]
    B --> C[lib/state.ts<br/>MatchState after every ball:<br/>score, RRR, batters, bowler, partnership,<br/>wickets in last 18, runs in last 6]
    C --> D[lib/tension.ts · Tension Engine<br/>deterministic + explainable<br/>win prob · closeness · stage · momentum · triggers]
    P[Fan types wishes in plain language] --> AI1[/api/parse-prefs<br/>Gemini Flash-Lite → zod-validated prefs/]
    AI1 -->|no key / error| R[keyword rules → same chips]
    AI1 --> E
    R --> E
    D --> E[lib/decider.ts<br/>personal score = tension × relevance<br/>threshold + rising + 12-ball cooldown + max 4]
    E --> F[/api/write-alert<br/>cache → Gemini Flash-Lite → template/]
    F --> G[UI: phone mock, tension graph,<br/>normal-app comparison, recap]
    D --> N[Normal score app simulator<br/>every wicket, 50/100, 15+ over, innings break]
    N --> G
```

**Key design decision:** the *decision* to ping is deterministic: reliable, explainable, testable and free to run. AI does what code can't: understanding what a fan wants in their own words, and writing a ping that sounds like a friend texting.

### Tension engine (`lib/tension.ts`)

All coefficients are hand-tuned and documented in the file.

- **Win probability.**
  - *Chase:* expected runs from the remaining balls (scoring rate 8.2 → 9.6 an over as the innings goes on, reduced when wickets get scarce relative to balls left, with a tail-ender penalty), compared with runs needed. Uncertainty is 2.2·√balls, passed through a logistic curve. 9 off the last over with 5 wickets in hand ≈ 54%.
  - *First innings:* projected total vs a par of 165, with extra spread for the unknown chase, so it lines up with the chase model at the innings break.
- **Tension (0-100)** = 55% × closeness × stage + 15% × stage + 30% × momentum, plus trigger bonuses.
  - closeness = `1 − |wp − 0.5| × 2`
  - stage: death overs of the chase weigh most
  - momentum = the swing in win chance over the last 6 balls
- **Triggers:** `CLOSE_FINISH` (≤ 18 balls left, win chance 25-75%), `LAST_OVER`, `MILESTONE` (45-49, 90-99), `HAT_TRICK_BALL`, `COLLAPSE` (3+ wickets in 18 balls), `FAVOURITE_PLAYER_IN` (your player walks out or comes on to bowl).
- Every result carries human-readable **reasons** ("CSK need 25 off 15 balls (RRR 10.00)", "Dhoni out (run out) for 2 off 8 at 12.4", "Win chance swung 24 pts in the last 6 balls"). These are what "Why now" shows.

### Decider (`lib/decider.ts`)

- **Personal score** = tension × relevance (0.8-1.5). Relevance goes up when it's your team, your team is in trouble, or a trigger matches what you asked for.
- **When it pings:**
  - a trigger you asked for fires directly;
  - otherwise the personal score must cross your threshold (low 72 / medium 62 / high 52) **and be rising**.
- **Limits:**
  - **12-ball cooldown**, unless a higher-priority trigger fires (last over > close finish = hat-trick > collapse = your player > milestone > tension);
  - **max 4 pings**, of which at most 2 come from tension alone.
- **"You can relax":** sent once, if the game dies (win chance outside ~7-93% for 6 balls) after a ping.
- **Normal-app simulator** for the comparison: every wicket, every 50/100, every over with 15+ runs, the innings break and the result.

Run `npm run timeline` to print the over-by-over score, win chance, tension and pings for both matches and all three preset fans ([docs/timeline.txt](docs/timeline.txt)). In the 2019 final the CSK fan is pinged when Dhoni walks out (10.3), right after Dhoni's run-out (12.5), during Watson's 20-run over (15.5) and at 25 off 15 (17.3). The neutral "thrillers only" fan gets just 25 off 15 and 9 off the last over.

## Exactly how AI is used

| Where | Model | Input → output | Guard rails |
| --- | --- | --- | --- |
| `POST /api/parse-prefs` | `gemini-flash-lite-latest` (or `GEMINI_MODEL`) | Fan's free text → `{ favouriteTeam, favouritePlayers[], modes[], sensitivity, language }` | Structured JSON output (`responseJsonSchema` generated from the zod schema), then a stricter **zod** validation. On no key, error, refusal or invalid output it falls back to a keyword parser, and the UI shows editable chips either way. |
| `POST /api/write-alert` | `gemini-flash-lite-latest` (or `GEMINI_MODEL`) | Compact JSON for the moment (score, need, balls left, batters, bowler, win chance, triggers, reasons, fan's team/players, language) → `{ title ≤ 6 words, body ≤ 22 words, whyNow ≤ 15 words }` | Structured output + **zod** word limits. **Grounding check:** every number in the alert must appear in the input, otherwise it's rejected. The facts are recomputed on the server from the real data; the client only says *which* ping it wants. |
| `scripts/precompute.ts` | `gemini-flash-lite-latest` | Replays both matches for the 3 preset fans in English and Hinglish and saves validated alerts to `data/cache/*.json` | Only validated, grounded alerts are saved. |

Order at runtime: **cache hit → live Gemini call → template**. Templates (`lib/alerts.ts`) are deterministic EN/Hinglish copy built from the same input, so **the deployed demo works fully with no API key**. The "Why now" sheet says which path wrote each ping. Prompts live in [`lib/prompts.ts`](lib/prompts.ts).

AI tools used to build it: Claude (product thinking), Claude Code (implementation).

## Run locally

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # vitest: parser, state, tension, decider, cooldown, fallbacks
npm run timeline     # text timeline of both matches
npm run build
```

Optional, for live AI and to fill the alert cache:

```bash
cp .env.example .env.local      # add GEMINI_API_KEY=... (free key from Google AI Studio)
npm run precompute              # writes data/cache/*.json (commit them)
```

## Deploy (Vercel)

```bash
npx vercel           # first time: log in, accept defaults (Next.js is auto-detected)
npx vercel --prod
```

Optionally set `GEMINI_API_KEY` in the Vercel project's environment variables. Without it, the app uses the committed cache and templates.

## Project layout

```
app/                 page + API routes (parse-prefs, write-alert)
components/          SwitchOnApp, Onboarding, LiveDemo, PhoneMock, TensionChart, Scorecard, WhyNowSheet, Recap
lib/                 cricsheet, state, tension, decider, pipeline, alerts, ai, prompts, schemas, recap, prefs-rules
data/matches/        the 2 real Cricsheet files
data/cache/          precomputed AI alerts
scripts/             precompute.ts, timeline.ts
tests/               vitest suites
```

## Honest limitations

- The lock-screen clock is **simulated** (Cricsheet has no timestamps): ~38 s a ball, 45 s between overs, a 20-minute innings break. The UI says so.
- The win-probability model is hand-tuned, not trained. It's good enough to rank moments, and it's explainable.
- "Your player walks out" peeks one delivery ahead in the replay, which stands in for a live feed announcing the new batter.
- DLS and super overs are out of scope (neither demo match has them).
- `data/cache/` ships empty until someone runs `npm run precompute` with a key; until then every ping uses the template copy.
