"use client";

import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { MatchState, Ping, TensionResult } from "@/lib/types";
import { shortName } from "@/lib/teams";

interface Props {
  states: MatchState[];
  tensions: TensionResult[];
  personal: number[];
  threshold: number;
  pings: Ping[];
  current: number;
  team1: string;
  team2: string;
  onPing?: (p: Ping) => void;
}

const H = 230;
const M = { top: 12, right: 12, bottom: 0, left: -18 };
const X_AXIS_H = 26;

interface Row {
  i: number;
  v: number | null;
}

export default function TensionChart({ states, tensions, personal, threshold, pings, current, team1, team2, onPing }: Props) {
  const data: Row[] = states.map((_, i) => ({ i, v: i <= current ? personal[i] : null }));
  const breakIdx = states.findIndex((s) => s.innings === 2);
  const ticks = states
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.isOverEnd && Number(s.overs.split(".")[0]) % 5 === 0 && s.overs.endsWith(".0"))
    .map(({ i }) => i);
  const visiblePings = pings.filter((p) => p.ballIdx <= current);
  // gradient spans the plot area in pixels so colour encodes the VALUE (blue = calm, red = hot), not the area's own height
  const plotTop = M.top;
  const plotBottom = H - M.bottom - X_AXIS_H;

  return (
    <div className="w-full" role="img" aria-label={`Tension for you over the match. Threshold ${threshold}. ${visiblePings.length} pings so far.`}>
      <ResponsiveContainer width="100%" height={H}>
        <AreaChart data={data} margin={M}>
          <defs>
            <linearGradient id="tensionFill" gradientUnits="userSpaceOnUse" x1="0" y1={plotTop} x2="0" y2={plotBottom}>
              <stop offset="0%" stopColor="#ff5a4e" stopOpacity={0.55} />
              <stop offset="45%" stopColor="#ffb547" stopOpacity={0.3} />
              <stop offset="100%" stopColor="#4d8dff" stopOpacity={0.12} />
            </linearGradient>
            <linearGradient id="tensionStroke" gradientUnits="userSpaceOnUse" x1="0" y1={plotTop} x2="0" y2={plotBottom}>
              <stop offset="0%" stopColor="#ff5a4e" />
              <stop offset="45%" stopColor="#ffb547" />
              <stop offset="100%" stopColor="#4d8dff" />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgb(255 255 255 / 0.06)" vertical={false} />
          <XAxis
            dataKey="i"
            type="number"
            domain={[0, states.length - 1]}
            ticks={ticks}
            height={X_AXIS_H}
            tickFormatter={(i: number) => states[i].overs.replace(".0", "")}
            tick={{ fill: "#9aa6bd", fontSize: 11 }}
            axisLine={{ stroke: "rgb(255 255 255 / 0.12)" }}
            tickLine={false}
          />
          <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tick={{ fill: "#9aa6bd", fontSize: 11 }} axisLine={false} tickLine={false} />
          <ReferenceLine x={breakIdx} stroke="rgb(255 255 255 / 0.25)" strokeDasharray="2 4" label={{ value: "2nd innings →", position: "insideTopLeft", fill: "#9aa6bd", fontSize: 10 }} />
          <ReferenceLine
            y={threshold}
            stroke="#2ef28f"
            strokeDasharray="5 4"
            strokeWidth={1.5}
            label={{ value: `Your threshold ${threshold}`, position: "insideTopLeft", fill: "#2ef28f", fontSize: 10 }}
          />
          <Tooltip
            cursor={{ stroke: "rgb(255 255 255 / 0.35)", strokeWidth: 1 }}
            isAnimationActive={false}
            content={({ active, label }) => {
              if (!active || label == null) return null;
              const i = Number(label);
              if (i > current) return null;
              const s = states[i];
              const t = tensions[i];
              const wp1 = Math.round(t.winProbTeam1 * 100);
              return (
                <div className="rounded-xl border border-line bg-surface-2/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
                  <div className="font-semibold text-ink">
                    {shortName(s.battingTeam)} {s.score}/{s.wickets} <span className="font-normal text-muted">({s.overs} ov, inn {s.innings})</span>
                  </div>
                  <div className="mt-1 text-muted">
                    Tension for you <span className="tabular font-semibold text-ink">{personal[i]}</span> · base {t.score}
                  </div>
                  <div className="text-muted">
                    Win chance {shortName(team1)} <span className="tabular text-ink">{Math.min(99, Math.max(1, wp1))}%</span> · {shortName(team2)}{" "}
                    <span className="tabular text-ink">{Math.min(99, Math.max(1, 100 - wp1))}%</span>
                  </div>
                </div>
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="v"
            stroke="url(#tensionStroke)"
            strokeWidth={2}
            fill="url(#tensionFill)"
            isAnimationActive={false}
            connectNulls={false}
            dot={false}
            activeDot={{ r: 4, stroke: "#05070d", strokeWidth: 2, fill: "#eef2f8" }}
          />
          {visiblePings.map((p) => (
            <ReferenceDot
              key={`${p.kind}-${p.ballIdx}`}
              x={p.ballIdx}
              y={personal[p.ballIdx]}
              r={7}
              fill={p.kind === "relax" ? "#4d8dff" : "#2ef28f"}
              stroke="#05070d"
              strokeWidth={2}
              onClick={() => onPing?.(p)}
              style={{ cursor: onPing ? "pointer" : undefined }}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[11px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-bg" /> Switch On ping
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-calm ring-2 ring-bg" /> &ldquo;You can relax&rdquo;
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0 w-4 border-t-2 border-dashed border-accent" /> Your threshold
        </span>
        <span className="ml-auto">x-axis: overs, 1st then 2nd innings</span>
      </div>
    </div>
  );
}
