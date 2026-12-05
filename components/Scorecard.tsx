import type { MatchInfo, MatchState, TensionResult } from "@/lib/types";
import { shortName } from "@/lib/teams";
import { bowlerFigures } from "@/lib/state";
import { displayName } from "@/lib/players";

export default function Scorecard({ info, s, t }: { info: MatchInfo; s: MatchState | null; t: TensionResult | null }) {
  if (!s || !t) {
    return (
      <div className="glass rounded-2xl p-4 text-sm text-muted">
        {shortName(info.team1)} to bat first · {info.venue} · {new Date(info.date + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}
      </div>
    );
  }
  const wp1 = Math.min(99, Math.max(1, Math.round(t.winProbTeam1 * 100)));
  return (
    <div className="glass rounded-2xl p-4">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div>
          <div className="text-xs uppercase tracking-wider text-muted">
            {s.isMatchEnd ? "Result" : `Innings ${s.innings} · ${shortName(s.battingTeam)} batting`}
          </div>
          <div className="tabular text-3xl font-semibold">
            {shortName(s.battingTeam)} {s.score}/{s.wickets}
            <span className="ml-2 text-base font-normal text-muted">{s.overs} ov</span>
          </div>
        </div>
        <div className="tabular flex gap-4 text-sm">
          <Kv k="CRR" v={s.crr.toFixed(2)} />
          {s.innings === 2 && s.rrr != null && !s.isMatchEnd && <Kv k="RRR" v={s.rrr.toFixed(2)} />}
          {s.innings === 2 && s.target != null && <Kv k="Target" v={String(s.target)} />}
        </div>
      </div>

      {s.isMatchEnd ? (
        <div className="mt-2 text-sm font-semibold text-accent">{info.outcomeText}</div>
      ) : (
        s.innings === 2 &&
        s.runsNeeded != null && (
          <div className="mt-1 text-sm text-ink">
            Need <span className="tabular font-semibold">{s.runsNeeded}</span> off <span className="tabular font-semibold">{s.ballsLeft}</span> balls
          </div>
        )
      )}

      <div className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <div className="space-y-1">
          {s.batters.map((b) => (
            <div key={b.name} className="flex justify-between gap-2">
              <span className="truncate">{displayName(b.name)}</span>
              <span className="tabular text-muted">
                <span className="text-ink">{b.runs}</span> ({b.balls})
              </span>
            </div>
          ))}
        </div>
        <div className="flex justify-between gap-2 sm:block sm:text-right">
          <span className="text-muted">Bowler</span>{" "}
          <span>
            {displayName(s.bowler.name)} <span className="tabular text-muted">{bowlerFigures(s.bowler)}</span>
          </span>
          <div className="hidden text-xs text-muted sm:block">
            Partnership <span className="tabular text-ink">{s.partnership.runs}</span> ({s.partnership.balls})
          </div>
        </div>
      </div>

      <div className="mt-3">
        <div className="mb-1 flex justify-between text-[11px] text-muted">
          <span>
            {shortName(info.team1)} <span className="tabular text-ink">{wp1}%</span>
          </span>
          <span>Win chance (Switch On model)</span>
          <span>
            <span className="tabular text-ink">{100 - wp1}%</span> {shortName(info.team2)}
          </span>
        </div>
        <div className="flex h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
          <div className="h-full bg-ink/80 transition-all duration-300" style={{ width: `${wp1}%` }} />
          <div className="w-0.5 bg-bg" />
          <div className="h-full flex-1 bg-muted/40" />
        </div>
      </div>
    </div>
  );
}

function Kv({ k, v }: { k: string; v: string }) {
  return (
    <div className="text-right">
      <div className="text-[10px] uppercase tracking-wider text-muted">{k}</div>
      <div className="font-semibold">{v}</div>
    </div>
  );
}
