"use client";

import { Contact } from "lucide-react";
import { ConnectWallet } from "@/auth/ConnectWallet";
import { WALLET } from "@/auth/tierCopy";
import { useWallet } from "@/auth/WalletState";
import { instagramUrl, readableLink, safeHref } from "@/lib/contactLink";
import type { RevealResult } from "@/lib/reveal";

/** What a free account is told instead of an address: connect a wallet, where this instance lets one connect. */
function WalletGate() {
  const { enabled } = useWallet();
  if (!enabled) return <p className="text-small text-fg-muted">{WALLET.revealNeedsWallet}</p>;
  return (
    <p role="status" className="text-small">
      <ConnectWallet className="font-medium text-accent-text underline-offset-2 hover:underline">{WALLET.revealGate}</ConnectWallet>
    </p>
  );
}

/**
 * Reveal for one creator, or what it gave once pressed: a way to connect a wallet on the free tier, the contact details on the
 * wallet tier. When the server could not check the wallet, the button stays, with the server's message under it, to be pressed
 * again. A creator the display object marks as having no public contact details gets the plain words instead, and nothing to press.
 */
export function Reveal({ handle, hasContact, result, onReveal, full = false }: { handle: string; hasContact: boolean; result: RevealResult | undefined; onReveal: () => void; full?: boolean }) {
  if (!hasContact || result?.kind === "none") {
    return (
      <p role="status" className="text-small text-fg-muted">
        {WALLET.noPublicContact}
      </p>
    );
  }
  if (result === undefined || result.kind === "retry") {
    return (
      <div className="flex flex-col items-start gap-1">
        <button
          type="button"
          onClick={onReveal}
          aria-label={`Reveal contact details for @${handle}`}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-control border bg-bg px-2.5 py-1 text-small font-medium transition-motion hover:bg-surface-2"
        >
          <Contact size={13} aria-hidden />
          Reveal{full && " contact"}
        </button>
        {result !== undefined && (
          <p role="status" className="text-small text-fg-muted">
            {result.message}
          </p>
        )}
      </div>
    );
  }
  if (result.kind === "needs-wallet") return <WalletGate />;
  const href = result.linkInBio === null ? null : safeHref(result.linkInBio);
  return (
    <div role="status" className="flex min-w-0 max-w-full flex-col gap-0.5 text-small">
      {result.email !== null && <span className="block truncate font-mono text-mono font-medium">{result.email}</span>}
      {href !== null && (
        <a href={href} target="_blank" rel="noopener noreferrer" className="block truncate font-medium text-accent-text underline-offset-2 hover:underline">
          {readableLink(href)}
        </a>
      )}
      {result.instagram !== null && (
        <a href={instagramUrl(result.instagram)} target="_blank" rel="noopener noreferrer" className="block truncate font-medium text-accent-text underline-offset-2 hover:underline">
          <span className="text-fg-muted">IG</span> @{result.instagram}
        </a>
      )}
      {full && result.placeholder && <span className="text-fg-muted">Placeholder, real lookups are not connected yet</span>}
    </div>
  );
}
