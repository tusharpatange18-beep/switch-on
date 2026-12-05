"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";

export interface PhoneNotification {
  id: string;
  app: string;
  icon: ReactNode;
  time: string;
  title: string;
  body: string;
  accent?: "switch" | "relax" | "plain";
  onClick?: () => void;
}

interface Props {
  label: string;
  clock: string;
  date: string;
  notifications: PhoneNotification[];
  footer?: ReactNode;
  badge?: ReactNode;
  buzzKey?: string | number;
  dim?: boolean;
  maxVisible?: number;
}

export default function PhoneMock({ label, clock, date, notifications, footer, badge, buzzKey, dim, maxVisible = 4 }: Props) {
  const shown = notifications.slice(0, maxVisible);
  const hidden = notifications.length - shown.length;
  return (
    <figure className="flex flex-col items-center gap-3">
      <motion.div
        key={buzzKey}
        animate={buzzKey ? { x: [0, -3, 3, -2, 2, 0] } : undefined}
        transition={{ duration: 0.35 }}
        className="relative h-[560px] w-[272px] shrink-0 rounded-[2.75rem] border border-white/15 bg-[#0b0d12] p-[9px] shadow-[0_40px_80px_-30px_rgb(0_0_0/0.9),inset_0_0_0_1px_rgb(255_255_255/0.04)] sm:h-[600px] sm:w-[292px]"
      >
        <div
          className={`relative h-full w-full overflow-hidden rounded-[2.2rem] ${dim ? "opacity-90" : ""}`}
          style={{
            background:
              "radial-gradient(120% 70% at 20% 0%, #1b2a4a 0%, transparent 60%), radial-gradient(120% 70% at 100% 100%, #0f3b2a 0%, transparent 55%), #070a12",
          }}
        >
          {/* notch */}
          <div className="absolute left-1/2 top-2.5 z-20 h-6 w-24 -translate-x-1/2 rounded-full bg-black" />
          {/* status bar */}
          <div className="relative z-10 flex items-center justify-between px-6 pt-3 text-[11px] font-medium text-white/80">
            <span className="tabular">{clock}</span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-3 rounded-[2px] border border-white/60" />
            </span>
          </div>
          {/* lock-screen clock */}
          <div className="relative z-10 mt-6 text-center">
            <div className="text-[13px] font-medium text-white/75">{date}</div>
            <div className="tabular text-[64px] font-semibold leading-none tracking-tight text-white sm:text-[70px]">{clock}</div>
          </div>
          {badge && <div className="relative z-10 mt-3 flex justify-center">{badge}</div>}

          {/* notifications */}
          <div className="relative z-10 mt-4 space-y-2 px-2.5" aria-live="polite">
            <AnimatePresence initial={false}>
              {shown.map((n) => (
                <motion.button
                  layout
                  key={n.id}
                  initial={{ opacity: 0, y: -24, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  onClick={n.onClick}
                  disabled={!n.onClick}
                  className={`block w-full rounded-2xl p-3 text-left backdrop-blur-xl ${
                    n.accent === "switch"
                      ? "bg-white/[0.14] ring-1 ring-accent/50"
                      : n.accent === "relax"
                        ? "bg-white/[0.12] ring-1 ring-calm/40"
                        : "bg-white/[0.1]"
                  } ${n.onClick ? "cursor-pointer hover:bg-white/[0.18]" : "cursor-default"}`}
                >
                  <div className="flex items-center gap-2 text-[11px] text-white/70">
                    <span className="grid h-4.5 w-4.5 place-items-center">{n.icon}</span>
                    <span className="font-semibold uppercase tracking-wide">{n.app}</span>
                    <span className="ml-auto tabular">{n.time}</span>
                  </div>
                  <div className="mt-1 text-[13.5px] font-semibold leading-snug text-white">{n.title}</div>
                  <div className="mt-0.5 text-[12.5px] leading-snug text-white/85">{n.body}</div>
                  {n.onClick && <div className="mt-1.5 text-[11px] font-medium text-accent">Tap for why now →</div>}
                </motion.button>
              ))}
            </AnimatePresence>
            {hidden > 0 && <div className="text-center text-[11px] text-white/60">+{hidden} more notification{hidden === 1 ? "" : "s"}</div>}
          </div>

          {footer && <div className="absolute inset-x-0 bottom-0 z-10 p-3">{footer}</div>}
          {/* home indicator */}
          <div className="absolute bottom-1.5 left-1/2 z-20 h-1 w-28 -translate-x-1/2 rounded-full bg-white/50" />
        </div>
      </motion.div>
      <figcaption className="text-xs font-medium uppercase tracking-wider text-muted">{label}</figcaption>
    </figure>
  );
}
