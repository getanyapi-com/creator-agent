"use client";

import { useRouter } from "next/navigation";
import { useState, type KeyboardEvent } from "react";
import { noneLeftMessage, type Allowance } from "@/auth/allowance";
import { useWallet } from "@/auth/WalletState";
import type { Tier } from "@/data/types";

const NOT_STARTED = "The follow-up could not be started.";
const PUBLIC_THREAD = "This thread is public. Follow-ups here are public too.";

interface Options {
  rootId: string;
  /** The tier of the thread's first question, which decides whether the thread is public. */
  rootTier: Tier;
  /** Called once the server has started the follow-up, so the page follows it at once. */
  onStarted: () => void;
}

/** Who pays for a follow-up and who can read it, for the tier it will run on in a thread of the given tier. */
export function payNote(tier: Tier, rootTier: Tier): string {
  if (tier === "free") return rootTier === "free" ? `Counts as 1 free question. ${PUBLIC_THREAD}` : "Counts as 1 free question.";
  return rootTier === "free" ? "Paid from your AnyAPI wallet. This thread is public, so follow-ups here are public too." : "Paid from your AnyAPI wallet. Private to your account.";
}

/** The asker's follow-up: its draft, sending it to the thread, and what came back. */
export function useFollowUp({ rootId, rootTier, onStarted }: Options) {
  const router = useRouter();
  const { enabled, tier } = useWallet();
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noneLeft, setNoneLeft] = useState(false);

  /** Sends the draft, or `override` (a suggested follow-up) in its place. */
  const submit = (override?: string) => {
    const question = (override ?? text).trim();
    if (pending || question === "") return;
    setPending(true);
    setError(null);
    setNoneLeft(false);
    fetch(`/api/runs/${rootId}/follow-up`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }) })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as { error?: string; allowance?: Allowance };
        if (res.status === 429 && body.allowance !== undefined) {
          setNoneLeft(true);
          throw new Error(noneLeftMessage(body.allowance));
        }
        // The wallet connection has just ended: the server now shows the account free, so the page is redrawn from it.
        if (res.status === 409) router.refresh();
        if (!res.ok) throw new Error(body.error ?? NOT_STARTED);
        setText("");
        onStarted();
        // The questions left today are read by the server for the page.
        router.refresh();
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : NOT_STARTED))
      .finally(() => setPending(false));
  };

  /** Enter sends; Shift+Enter keeps a new line, and Enter that ends an IME composition does not send. */
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.metaKey || event.ctrlKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  };

  return { text, setText, pending, error, noneLeft, tier, enabled, note: payNote(tier, rootTier), submit, onKeyDown };
}
