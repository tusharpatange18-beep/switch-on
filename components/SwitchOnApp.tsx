"use client";

import { useState } from "react";
import type { Prefs } from "@/lib/types";
import { PROFILES } from "@/lib/profiles";
import Onboarding from "./Onboarding";
import LiveDemo from "./LiveDemo";
import { PowerIcon } from "./Icons";

export type Screen = "onboard" | "live";

export default function SwitchOnApp() {
  const [screen, setScreen] = useState<Screen>("onboard");
  const [prefs, setPrefs] = useState<Prefs>(PROFILES[0].prefs);
  const [matchId, setMatchId] = useState("ipl2019-final");

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-4 pb-10 sm:px-6">
      <header className="flex items-center justify-between py-4">
        <button
          onClick={() => setScreen("onboard")}
          className="flex items-center gap-2 text-left"
          aria-label="Switch On, back to setup"
        >
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-accent text-accent-ink shadow-[0_0_24px_rgb(46_242_143/0.45)]">
            <PowerIcon className="h-4.5 w-4.5" />
          </span>
          <span className="text-lg font-semibold tracking-tight">Switch On</span>
        </button>
        <span className="hidden text-xs text-muted sm:block">AI match-watching assistant · prototype</span>
      </header>

      {screen === "onboard" ? (
        <Onboarding
          prefs={prefs}
          setPrefs={setPrefs}
          matchId={matchId}
          setMatchId={setMatchId}
          onStart={() => {
            setScreen("live");
            window.scrollTo({ top: 0 });
          }}
        />
      ) : (
        <LiveDemo key={`${matchId}-${JSON.stringify(prefs)}`} matchId={matchId} prefs={prefs} onEdit={() => setScreen("onboard")} />
      )}
    </div>
  );
}
