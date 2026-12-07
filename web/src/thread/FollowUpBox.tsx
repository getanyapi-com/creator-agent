"use client";

import { ArrowUp, Sparkles } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { ConnectWallet } from "@/auth/ConnectWallet";
import { QuestionsLeft } from "@/auth/QuestionsLeft";
import { WALLET } from "@/auth/tierCopy";
import { Logo } from "@/brand/Logo";
import type { ThreadView, Tier } from "@/data/types";
import { AGENT_NAME } from "@/lib/brand";
import { buildIcebreakers } from "@/thread/icebreakers";
import { useFollowUp } from "@/thread/useFollowUp";

/** The tallest the box grows as the draft wraps, matching its max-h-40 (10rem); past it the draft scrolls. */
const MAX_INPUT_PX = 160;

interface Props {
  rootId: string;
  /** The tier of the thread's first question, which decides whether the thread is public. */
  rootTier: Tier;
  /** The latest finished turn, whose suggested follow-ups sit above the box. */
  latestTurn: ThreadView;
  /** Called once the server has started the follow-up, so the page follows it at once. */
  onStarted: () => void;
}

/**
 * The asker's follow-up dock, pinned to the bottom of the thread: suggested follow-ups shelved above a
 * floating box until the asker starts typing. The box grows upwards as the draft wraps.
 */
export function FollowUpBox({ rootId, rootTier, latestTurn, onStarted }: Props) {
  const { text, setText, pending, error, noneLeft, tier, enabled, note, submit, onKeyDown } = useFollowUp({ rootId, rootTier, onStarted });
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const icebreakers = buildIcebreakers(latestTurn);
  const typing = text.trim().length > 0;

  // Sized to its content on every change, so it grows in every browser; the dock is pinned at its bottom, so it grows upwards.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (el === null) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_INPUT_PX)}px`;
  }, [text]);

  return (
    <section
      aria-label={`Follow up with ${AGENT_NAME}`}
      className="pointer-events-none sticky bottom-0 z-30 bg-linear-to-t from-bg via-bg/95 to-transparent px-4 pt-8 pb-4 sm:px-6"
    >
      <div className="pointer-events-auto mx-auto max-w-3xl">
        {!typing && icebreakers.length > 0 && (
          <div className="mb-2.5 flex items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap">
            {icebreakers.map((item) => (
              <button
                key={item.label}
                type="button"
                title={item.prompt}
                disabled={pending}
                onClick={() => submit(item.prompt)}
                className="inline-flex max-w-full shrink-0 items-center gap-1.5 rounded-full border bg-surface/95 px-3 py-1.5 text-left text-small text-fg shadow-xs backdrop-blur-sm transition-motion hover:border-accent hover:bg-accent-soft hover:text-accent-text disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Sparkles size={13} aria-hidden="true" className="shrink-0 text-accent-text" />
                {item.label}
              </button>
            ))}
          </div>
        )}
        <form
          className="flex items-end gap-2.5 rounded-2xl border bg-surface p-2 pl-3 shadow-lg transition-motion focus-within:border-accent"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <span className="mb-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full border bg-bg">
            <Logo className="size-6" />
          </span>
          <label htmlFor="follow-up" className="sr-only">
            Your follow-up
          </label>
          <textarea
            id="follow-up"
            ref={inputRef}
            rows={1}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={`Ask ${AGENT_NAME} a follow-up...`}
            className="max-h-40 min-w-0 flex-1 resize-none overflow-y-auto bg-transparent py-2 text-body leading-snug outline-none placeholder:text-fg-subtle"
          />
          <button
            type="submit"
            aria-label="Follow up"
            disabled={!typing || pending}
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg transition-motion disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-fg-subtle"
          >
            <ArrowUp size={17} />
          </button>
        </form>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-2 text-mono text-fg-subtle">
          <span>{note}</span>
          {tier === "free" && <QuestionsLeft className="text-mono text-fg-subtle" />}
        </div>
        {error !== null && (
          <p role="status" className="mt-2 rounded-control border bg-surface-2 px-3 py-2 text-small text-fg">
            {error}
            {noneLeft && enabled && (
              <>
                {" "}
                <ConnectWallet className="font-medium text-accent-text underline-offset-2 hover:underline">{WALLET.noneLeftOffer}</ConnectWallet>.
              </>
            )}
          </p>
        )}
      </div>
    </section>
  );
}
