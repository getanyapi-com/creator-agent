"use client";

import { createContext, useContext } from "react";
import type { ReplayStep } from "@/data/types";

/** Set around a thread whose research is happening now: steps arrive from the server as they happen. */
export const LiveRunContext = createContext<{ elapsedMs: number } | null>(null);

export interface RunProgress {
  /** True while the research is running for real. */
  live: boolean;
  /** True once the research has finished; a finished thread shows its answer at once. */
  done: boolean;
  /** Time since the question was asked, while live. */
  elapsedMs: number | null;
  /** How many steps are shown: all of them, live or finished. */
  shown: number;
}

/** Where a thread's research stands: running now inside a LiveRunContext, finished otherwise. */
export function useRunProgress(steps: readonly ReplayStep[]): RunProgress {
  const liveRun = useContext(LiveRunContext);
  const live = liveRun !== null;
  return { live, done: !live, elapsedMs: liveRun?.elapsedMs ?? null, shown: steps.length };
}
