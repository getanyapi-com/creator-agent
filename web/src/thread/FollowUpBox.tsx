"use client";

import { ArrowUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { noneLeftMessage, type Allowance } from "@/auth/allowance";
import { ConnectWallet } from "@/auth/ConnectWallet";
import { QuestionsLeft } from "@/auth/QuestionsLeft";
import { WALLET } from "@/auth/tierCopy";
import { useWallet } from "@/auth/WalletState";
import { Logo } from "@/brand/Logo";
import type { Tier } from "@/data/types";
import { AGENT_NAME } from "@/lib/brand";

const NOT_STARTED = "The follow-up could not be started.";
const PUBLIC_THREAD = "This thread is public. Follow-ups here are public too.";

interface Props {
  rootId: string;
  /** The tier of the thread's first question, which decides whether the thread is public. */
  rootTier: Tier;
  /** Called once the server has started the follow-up, so the page follows it at once. */
  onStarted: () => void;
}

/** Who pays for a follow-up and who can read it, for the tier it will run on in a thread of the given tier. */
function payNote(tier: Tier, rootTier: Tier): string {
  if (tier === "free") return rootTier === "free" ? `Counts as 1 free question. ${PUBLIC_THREAD}` : "Counts as 1 free question.";
  return rootTier === "free" ? "Paid from your AnyAPI wallet. This thread is public, so follow-ups here are public too." : "Paid from your AnyAPI wallet. Private to your account.";
}

/** The asker's box under the last turn: another question in the same thread, which starts from what the thread has found. */
export function FollowUpBox({ rootId, rootTier, onStarted }: Props) {
  const router = useRouter();
  const { enabled, tier } = useWallet();
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [noneLeft, setNoneLeft] = useState(false);

  const submit = () => {
    const question = text.trim();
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

  return (
    <section aria-label={`Follow up with ${AGENT_NAME}`} className="mt-14 max-w-3xl border-t pt-10">
      <p className="flex items-center gap-2 text-small font-medium text-fg-muted">
        <Logo className="size-5 shrink-0" />
        {`Follow up with ${AGENT_NAME}`}
      </p>
      <form
        className="mt-3 flex items-end gap-2 rounded-card border bg-bg p-2 pl-4 shadow-sm transition-motion focus-within:border-accent"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <label htmlFor="follow-up" className="sr-only">
          Your follow-up
        </label>
        <textarea
          id="follow-up"
          rows={2}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={`Ask ${AGENT_NAME} to narrow filters, watch more videos, or find similar creators...`}
          className="min-w-0 flex-1 resize-none bg-transparent py-1.5 outline-none placeholder:text-fg-subtle"
        />
        <button
          type="submit"
          aria-label="Follow up"
          disabled={text.trim() === "" || pending}
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-control bg-accent text-accent-fg transition-motion disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-fg-subtle"
        >
          <ArrowUp size={18} />
        </button>
      </form>
      <p className="mt-3 text-small text-fg-muted">{payNote(tier, rootTier)}</p>
      {tier === "free" && <QuestionsLeft className="mt-2 text-small text-fg-muted" />}
      {error !== null && (
        <p role="status" className="mt-3 rounded-control bg-surface-2 px-3 py-2 text-small">
          {error}
          {noneLeft && enabled && (
            <>
              {" "}
              <ConnectWallet className="font-medium text-accent-text underline-offset-2 hover:underline">{WALLET.noneLeftOffer}</ConnectWallet>.
            </>
          )}
        </p>
      )}
    </section>
  );
}
