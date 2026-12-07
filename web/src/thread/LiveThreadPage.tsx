"use client";

import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { changesStill, type LiveRun } from "@/data/live";
import { liveTurns } from "@/data/liveThread";
import { ThreadPage } from "@/thread/ThreadPage";

/**
 * The elapsed time is shown in whole seconds, so the page asks the server for news once a second, the
 * same tick that moves the clock; it keeps that pace after the answer while its images are still being
 * saved. Progress lives on the server, so a reload picks up where it was.
 */
const TICK_MS = 1000;

/**
 * A live thread: each turn's steps as they happen, then its answer through the same components as a recorded one.
 * The clock is the researching turn's own, so a follow-up asked later starts from its own question, not the thread's first.
 */
export function LiveThreadPage({ initial, isAsker }: { initial: LiveRun; isAsker: boolean }) {
  const [run, setRun] = useState(initial);
  const turns = useMemo(() => liveTurns(run), [run]);
  const active = turns.find((turn) => turn.run.status === "running")?.run ?? null;
  const activeId = active?.id ?? null;
  // The clock's reading, tagged with the turn it was read for, so a turn that has just started never shows the last one's time.
  const [clock, setClock] = useState<{ id: string; ms: number } | null>(null);
  const liveMs = active === null ? null : clock?.id === active.id ? clock.ms : active.elapsedMs;
  const asking = changesStill(run);
  const id = run.id;

  const follow = (next: LiveRun | null) => {
    if (next !== null) setRun(next);
  };
  const fetchRun = () =>
    fetch(`/api/runs/${id}`, { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<LiveRun>) : null))
      .then(follow)
      .catch(() => undefined);
  const startedAt = useEffectEvent(() => Date.now() - (active?.elapsedMs ?? 0));
  const poll = useEffectEvent(() => void fetchRun());

  useEffect(() => {
    if (!asking) return;
    const started = startedAt();
    const timer = window.setInterval(() => {
      if (activeId !== null) setClock({ id: activeId, ms: Date.now() - started });
      poll();
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [asking, activeId]);

  // The same tree before and after an answer arrives, so the page keeps its state and does not replay what was just watched.
  const [root, ...followUps] = turns;
  return (
    <ThreadPage
      thread={root!.thread}
      rootLiveElapsedMs={root!.run.id === activeId ? liveMs : null}
      followUps={followUps.map((turn) => ({ thread: turn.thread, liveElapsedMs: turn.run.id === activeId ? liveMs : null }))}
      isAsker={isAsker}
      canFollowUp
      onFollowUpStarted={() => void fetchRun()}
    />
  );
}
