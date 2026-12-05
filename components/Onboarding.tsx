"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import type { Mode, Prefs } from "@/lib/types";
import { PROFILES } from "@/lib/profiles";
import { getDemoMatches } from "@/lib/matches";
import { allPlayers, displayName, matchPlayer, playerTeams, type PlayerMatch } from "@/lib/players";
import { shortName } from "@/lib/teams";
import { runMatch } from "@/lib/pipeline";
import { CheckIcon, PowerIcon, SparkIcon, XIcon } from "./Icons";

const MODE_LABEL: Record<Mode, string> = {
  "close-finish": "Close finish",
  "team-in-trouble": "My team in trouble",
  "player-moments": "My player in action",
  milestones: "50s & 100s",
  collapse: "Collapse",
  "hat-trick": "Hat-trick ball",
};
const SENS_LABEL: Record<Prefs["sensitivity"], string> = { low: "Rarely", medium: "Sometimes", high: "Often" };

type Source = "preset" | "ai" | "rules" | "default" | null;

interface Props {
  prefs: Prefs;
  setPrefs: (p: Prefs) => void;
  matchId: string;
  setMatchId: (id: string) => void;
  onStart: () => void;
}

export default function Onboarding({ prefs, setPrefs, matchId, setMatchId, onStart }: Props) {
  const matches = useMemo(() => getDemoMatches(), []);
  const teams = useMemo(() => [...new Set(matches.flatMap((m) => m.match.info.teams))], [matches]);
  const squad = useMemo(() => [...new Set(matches.flatMap((m) => allPlayers(m.match.info.players)))].sort(), [matches]);
  const teamsOf = useMemo(() => playerTeams(matches.map((m) => m.match.info.players)), [matches]);
  // hero numbers, computed from the real final rather than hard-coded
  const heroStats = useMemo(() => {
    const final = matches[0];
    const runs = PROFILES.map((p) => runMatch(final.match, final.states, p.prefs));
    const counts = runs.map((r) => r.decision.pings.filter((x) => x.kind === "switch-on").length);
    const lo = Math.min(...counts);
    const hi = Math.max(...counts);
    return { normal: runs[0].normal.length, pings: lo === hi ? `${lo}` : `${lo}–${hi}` };
  }, [matches]);

  const [text, setText] = useState(PROFILES[0].text);
  const [source, setSource] = useState<Source>("preset");
  const [loading, setLoading] = useState(false);
  const [newPlayer, setNewPlayer] = useState("");
  const [ambiguous, setAmbiguous] = useState<PlayerMatch[]>([]);

  async function understand() {
    if (!text.trim()) return;
    setLoading(true);
    try {
      const res = await fetch("/api/parse-prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = (await res.json()) as { prefs: Prefs; source: Source; ambiguous?: PlayerMatch[] };
      setPrefs(data.prefs);
      setSource(data.source);
      setAmbiguous(data.ambiguous ?? []);
    } catch {
      setSource("default");
    } finally {
      setLoading(false);
    }
  }

  const set = (patch: Partial<Prefs>) => setPrefs({ ...prefs, ...patch });
  const toggleMode = (m: Mode) =>
    set({ modes: prefs.modes.includes(m) ? prefs.modes.filter((x) => x !== m) : [...prefs.modes, m] });
  /** Add what the fan typed: resolved to a Cricsheet name, or ask with chips if it could be several players. */
  const addPlayer = (typed: string) => {
    const raw = typed.trim();
    if (!raw) return;
    const m = matchPlayer(raw, squad, teamsOf, prefs.favouriteTeam);
    if (!m.player && m.options.length > 1) {
      setAmbiguous((list) => [...list.filter((x) => x.input !== m.input), m]);
      setNewPlayer("");
      return;
    }
    const n = m.player ?? raw; // not in the demo squads: keep exactly what was typed
    if (prefs.favouritePlayers.some((p) => p.toLowerCase() === n.toLowerCase()) || prefs.favouritePlayers.length >= 5) return;
    const modes = prefs.modes.includes("player-moments") ? prefs.modes : [...prefs.modes, "player-moments" as Mode];
    set({ favouritePlayers: [...prefs.favouritePlayers, n], modes });
    setNewPlayer("");
  };

  const sourceBadge =
    source === "ai"
      ? { text: "Understood by Gemini", cls: "text-accent" }
      : source === "rules"
        ? { text: "Understood offline (no AI key) · edit anything", cls: "text-warm" }
        : source === "default"
          ? { text: "Couldn't parse that · defaults loaded, edit below", cls: "text-warm" }
          : source === "preset"
            ? { text: "Preset fan profile", cls: "text-muted" }
            : null;

  return (
    <main className="grid gap-8 pt-2 lg:grid-cols-[1.05fr_1fr] lg:gap-12 lg:pt-8">
      {/* Hero */}
      <section className="flex flex-col justify-center">
        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-4 inline-flex w-fit items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs text-muted"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-accent" /> For fans who can&apos;t watch all 3.5 hours
        </motion.p>
        <motion.h1
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl"
        >
          Stop checking the score.
          <br />
          <span className="bg-gradient-to-r from-accent to-[#7df9c1] bg-clip-text text-transparent">We&apos;ll tell you when to switch on.</span>
        </motion.h1>
        <motion.p
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg"
        >
          Switch On follows the match ball by ball, works out when it&apos;s about to get tense <em className="text-ink not-italic">for you</em>,
          and sends one well-timed ping. The rest of the time it stays quiet.
        </motion.p>
        <div className="mt-6 hidden gap-6 text-sm text-muted lg:flex">
          <Stat k={String(heroStats.normal)} v="alerts from a normal score app in the IPL 2019 final" />
          <Stat k={heroStats.pings} v="pings from Switch On for our three preset fans" />
        </div>
      </section>

      {/* Setup card */}
      <section className="glass rounded-3xl p-4 sm:p-6">
        <label htmlFor="wish" className="text-sm font-medium">
          When should I disturb you?
        </label>
        <div className="mt-2 flex flex-wrap gap-2">
          {PROFILES.map((p) => (
            <button
              key={p.id}
              onClick={() => {
                setText(p.text);
                setPrefs(p.prefs);
                setSource("preset");
                setAmbiguous([]);
              }}
              className={`rounded-full border px-3 py-1 text-xs transition ${
                text === p.text ? "border-accent/60 bg-accent/10 text-ink" : "border-line text-muted hover:text-ink"
              }`}
            >
              {p.name}
            </button>
          ))}
        </div>
        <textarea
          id="wish"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setSource(null);
          }}
          rows={3}
          maxLength={500}
          placeholder="e.g. Only ping me if CSK are in trouble or Dhoni comes out to bat. I'm in office, so not too often."
          className="mt-3 w-full resize-none rounded-2xl border border-line bg-bg/60 p-3 text-[15px] leading-relaxed outline-none placeholder:text-muted/60 focus:border-accent/60"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <span className={`text-xs ${sourceBadge?.cls ?? ""}`} aria-live="polite">
            {sourceBadge?.text}
          </span>
          <button
            onClick={understand}
            disabled={loading || !text.trim()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm font-medium text-bg transition hover:bg-white disabled:opacity-50"
          >
            <SparkIcon className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Reading…" : "Understand me"}
          </button>
        </div>

        <div className="mt-5 space-y-4 border-t border-line pt-5">
          <Field label="My team">
            <Chip active={!prefs.favouriteTeam} onClick={() => set({ favouriteTeam: null })}>
              No team
            </Chip>
            {teams.map((t) => (
              <Chip key={t} active={prefs.favouriteTeam === t} onClick={() => set({ favouriteTeam: t })}>
                {shortName(t)}
              </Chip>
            ))}
            {prefs.favouriteTeam && !teams.includes(prefs.favouriteTeam) && <Chip active>{prefs.favouriteTeam}</Chip>}
          </Field>

          <Field label="My players">
            {prefs.favouritePlayers.map((p) => (
              <span key={p} className="inline-flex items-center gap-1 rounded-full border border-accent/50 bg-accent/10 py-1 pl-3 pr-1.5 text-sm">
                {displayName(p)}
                <button
                  onClick={() => set({ favouritePlayers: prefs.favouritePlayers.filter((x) => x !== p) })}
                  className="grid h-5 w-5 place-items-center rounded-full text-muted hover:bg-white/10 hover:text-ink"
                  aria-label={`Remove ${displayName(p)}`}
                >
                  <XIcon className="h-3 w-3" />
                </button>
              </span>
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                addPlayer(newPlayer);
              }}
              className="inline-flex"
            >
              <input
                value={newPlayer}
                onChange={(e) => setNewPlayer(e.target.value)}
                list="squad"
                placeholder="+ add player"
                aria-label="Add a favourite player"
                className="w-32 rounded-full border border-dashed border-line bg-transparent px-3 py-1 text-sm outline-none placeholder:text-muted focus:border-accent/60"
              />
              <datalist id="squad">
                {squad.map((p) => (
                  <option key={p} value={displayName(p)} />
                ))}
              </datalist>
            </form>
          </Field>
          {ambiguous.map((a) => (
            <div key={a.input} className="-mt-1 flex flex-wrap items-center gap-2 rounded-2xl border border-warm/40 bg-warm/[0.06] p-2.5 text-sm" role="group" aria-label={`Which ${a.input}?`}>
              <span className="text-warm">Which &ldquo;{a.input}&rdquo;?</span>
              {a.options.map((o) => (
                <Chip
                  key={o}
                  onClick={() => {
                    addPlayer(o);
                    setAmbiguous((list) => list.filter((x) => x.input !== a.input));
                  }}
                >
                  {displayName(o)}
                </Chip>
              ))}
              <button
                onClick={() => setAmbiguous((list) => list.filter((x) => x.input !== a.input))}
                className="ml-auto text-xs text-muted hover:text-ink"
              >
                Neither
              </button>
            </div>
          ))}

          <Field label="Ping me for">
            {(Object.keys(MODE_LABEL) as Mode[]).map((m) => (
              <Chip key={m} active={prefs.modes.includes(m)} onClick={() => toggleMode(m)}>
                {prefs.modes.includes(m) && <CheckIcon className="h-3 w-3" />}
                {MODE_LABEL[m]}
              </Chip>
            ))}
          </Field>

          {/* wraps onto two rows whenever the card is too narrow for both groups side by side */}
          <div className="flex flex-wrap gap-x-8 gap-y-4">
            <Field label="How often">
              <Segmented
                value={prefs.sensitivity}
                options={(["low", "medium", "high"] as const).map((v) => ({ v, label: SENS_LABEL[v] }))}
                onChange={(v) => set({ sensitivity: v })}
              />
            </Field>
            <Field label="Language">
              <Segmented
                value={prefs.language}
                options={[
                  { v: "en" as const, label: "English" },
                  { v: "hinglish" as const, label: "Hinglish" },
                ]}
                onChange={(v) => set({ language: v })}
              />
            </Field>
          </div>
        </div>

        <div className="mt-6 border-t border-line pt-5">
          <p className="text-sm font-medium">Replay a real match as if it&apos;s live</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {matches.map((m) => (
              <button
                key={m.id}
                onClick={() => setMatchId(m.id)}
                className={`rounded-2xl border p-3 text-left transition ${
                  matchId === m.id ? "border-accent/60 bg-accent/[0.07]" : "border-line hover:border-white/20"
                }`}
                aria-pressed={matchId === m.id}
              >
                <div className="text-sm font-semibold">{m.label}</div>
                <div className="mt-0.5 text-xs text-muted">{m.blurb}</div>
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={onStart}
          disabled={prefs.modes.length === 0}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-accent py-3.5 text-base font-semibold text-accent-ink shadow-[0_10px_40px_-10px_rgb(46_242_143/0.7)] transition hover:brightness-110 disabled:opacity-50"
        >
          <PowerIcon className="h-5 w-5" /> Start watching for me
        </button>
        {prefs.modes.length === 0 && <p className="mt-2 text-center text-xs text-warm">Pick at least one thing to be pinged for.</p>}
        <p className="mt-3 text-center text-[11px] text-muted">Real ball-by-ball data from Cricsheet, replayed. Nothing here is made up.</p>
      </section>
    </main>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div className="max-w-[13rem]">
      <div className="tabular text-3xl font-semibold text-ink">{k}</div>
      <div className="mt-1 leading-snug">{v}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">{label}</div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

function Chip({ active, onClick, children }: { active?: boolean; onClick?: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={!!active}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition ${
        active ? "border-accent/60 bg-accent/10 text-ink" : "border-line text-muted hover:border-white/20 hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-full border border-line bg-bg/60 p-1" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.v}
          role="radio"
          aria-checked={value === o.v}
          onClick={() => onChange(o.v)}
          className={`rounded-full px-3 py-1 text-sm transition ${value === o.v ? "bg-ink text-bg" : "text-muted hover:text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
