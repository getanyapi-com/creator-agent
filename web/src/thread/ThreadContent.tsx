"use client";

import { useState } from "react";
import { useRemoveThread } from "@/auth/RemoveThread";
import { formatStamp } from "@/lib/format";
import type { ThreadView } from "@/data/types";
import { Header } from "@/components/Header";
import { FollowUpBox } from "@/thread/FollowUpBox";
import { ThreadActions } from "@/thread/ThreadActions";
import { ThreadTurn } from "@/thread/ThreadTurn";
import { WatchPage } from "@/components/watch/WatchPage";

/** A follow-up turn, with the clock of its research while it runs (null once it has stopped). */
export interface FollowUpTurn {
  thread: ThreadView;
  liveElapsedMs: number | null;
}

export interface ThreadContentProps {
  thread: ThreadView;
  followUps?: readonly FollowUpTurn[];
  /** The first question's research clock while it runs; null or absent once it has stopped. */
  rootLiveElapsedMs?: number | null;
  isAsker: boolean;
  /** True on a thread that takes follow-ups (a live one, not a recorded answer). */
  canFollowUp?: boolean;
  onFollowUpStarted?: () => void;
}

/** A thread as a video wall: the question, then each turn's reply with its creators' proof videos, which play in the watch sidebar; the asker's follow-up dock pinned to the bottom. */
export function ThreadContent({ thread, followUps = [], rootLiveElapsedMs = null, isAsker, canFollowUp = false, onFollowUpStarted = () => undefined }: ThreadContentProps) {
  const [removed, setRemoved] = useState(false);
  const removeThread = useRemoveThread();
  const asked = formatStamp(thread.askedAt);
  const turns = [thread, ...followUps.map((f) => f.thread)];
  const running = [rootLiveElapsedMs, ...followUps.map((f) => f.liveElapsedMs)].filter((ms) => ms !== null).length;
  const showDock = !removed && canFollowUp && isAsker && running === 0;
  const latestTurn = turns.at(-1) ?? thread;
  return (
    <WatchPage turns={turns} settledTurns={turns.length - running}>
      <Header showNewQuestion />
      <main className={`mx-auto max-w-6xl px-4 sm:px-6 ${showDock ? "pb-12" : "pb-24"}`}>
        {removed ? (
          <p className="mt-10 rounded-card border bg-surface p-4">You removed this thread. It is no longer public.</p>
        ) : (
          <>
            <div className="max-w-3xl pt-8 sm:pt-10">
              <p className="text-small text-fg-subtle">
                {thread.tier === "free" ? "Public question" : "Private question"}
                {asked !== null && ` · ${asked}`}
              </p>
              <h1 className="mt-2 text-[26px] leading-tight font-semibold tracking-tight text-balance sm:text-display">{thread.question}</h1>
              <div className="mt-3">
                <ThreadActions isAsker={isAsker} onRemove={() => removeThread(() => setRemoved(true))} />
              </div>
            </div>
            <ThreadTurn thread={thread} liveElapsedMs={rootLiveElapsedMs} />
            {followUps.map((turn) => (
              <FollowUp key={turn.thread.id} turn={turn} />
            ))}
          </>
        )}
      </main>
      {showDock && <FollowUpBox rootId={thread.id} rootTier={thread.tier} latestTurn={latestTurn} onStarted={onFollowUpStarted} />}
    </WatchPage>
  );
}

/** A follow-up: the asker's question, set apart from the reply under it. */
function FollowUp({ turn }: { turn: FollowUpTurn }) {
  const asked = formatStamp(turn.thread.askedAt);
  return (
    <section aria-label="Follow-up" className="mt-14 border-t pt-10">
      <div className="max-w-3xl">
        <p className="text-small text-fg-subtle">
          Follow-up
          {asked !== null && ` · ${asked}`}
        </p>
        <h2 className="mt-1.5 text-[22px] leading-tight font-semibold tracking-tight text-balance">{turn.thread.question}</h2>
      </div>
      <ThreadTurn thread={turn.thread} liveElapsedMs={turn.liveElapsedMs} />
    </section>
  );
}
