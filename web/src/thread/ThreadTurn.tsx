"use client";

import { Logo } from "@/brand/Logo";
import { AnswerText } from "@/components/AnswerText";
import { CriteriaLine } from "@/components/CriteriaLine";
import { WatchTurnContext } from "@/components/watch/WatchContext";
import type { ThreadView } from "@/data/types";
import { AGENT_NAME } from "@/lib/brand";
import { LiveRunContext, useRunProgress } from "@/lib/useReplay";
import { Notes } from "@/thread/Notes";
import { Patterns } from "@/thread/Patterns";
import { ResearchBar } from "@/thread/ResearchBar";
import { Section } from "@/thread/Section";
import { WalletStopNote } from "@/thread/WalletStopNote";

/**
 * One turn of a thread, the first question's or a follow-up's: the agent's reply, its research and then its answer.
 * Only a turn that is researching now gets a live context, so an earlier turn stays whole while a later one runs.
 */
export function ThreadTurn({ thread, liveElapsedMs }: { thread: ThreadView; liveElapsedMs: number | null }) {
  return (
    <LiveRunContext value={liveElapsedMs === null ? null : { elapsedMs: liveElapsedMs }}>
      <WatchTurnContext value={thread.id}>
        <TurnReply thread={thread} />
      </WatchTurnContext>
    </LiveRunContext>
  );
}

function TurnReply({ thread }: { thread: ThreadView }) {
  const progress = useRunProgress(thread.steps);
  const research = <ResearchBar steps={thread.steps} cost={thread.cost} progress={progress} />;
  return (
    <>
      {/* Who is answering: a finished turn's research is a quiet line under the name; a live one is a card under it. */}
      <div className="mt-6 flex items-start gap-3">
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border bg-surface">
          <Logo className="size-6" />
        </span>
        <div className="min-w-0 flex-1 pt-1">
          <p className="text-small">
            <span className="font-semibold text-fg">{AGENT_NAME}</span>
            {progress.live && <span className="ml-2 text-fg-muted">Watching reels...</span>}
          </p>
          {progress.done && <div className="mt-0.5">{research}</div>}
        </div>
      </div>
      {progress.live && <div className="mt-3">{research}</div>}
      {thread.walletStop !== null && <WalletStopNote stop={thread.walletStop} />}
      {progress.done && (
        <>
          <AnswerText sentences={thread.answer} implied={thread.finishedBy === "unconfirmed" ? "limit" : undefined} className="mt-6 max-w-3xl sm:text-lead" />
          <CriteriaLine text={thread.criteriaLine} className="mt-4 max-w-3xl" />
          {thread.sections.map((section, index) => (
            <Section key={index} section={section} />
          ))}
          {thread.close !== null && <Section section={thread.close} />}
          <Patterns patterns={thread.patterns} />
          <Notes thread={thread} />
        </>
      )}
    </>
  );
}
