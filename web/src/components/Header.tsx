"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { AccountButton } from "@/auth/AccountButton";
import { WalletButton } from "@/auth/WalletButton";
import { Logo } from "@/brand/Logo";
import { useHref } from "@/dev/useHref";
import { ANYAPI_URL, PRODUCT_NAME, PROVIDER_CREDIT } from "@/lib/brand";
import { ThemeToggle } from "@/components/ThemeToggle";

export function Header({ showNewQuestion = false }: { showNewQuestion?: boolean }) {
  const href = useHref();
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-2 whitespace-nowrap">
          <Link href={href("/")} className="flex items-center gap-1.5 text-lead font-semibold tracking-tight">
            <Logo className="size-7 shrink-0" />
            {PRODUCT_NAME}
          </Link>
          {/* The credit leaves the site, so it opens a new tab; on a phone the wallet control needs its room. */}
          <a
            href={ANYAPI_URL}
            target="_blank"
            rel="noopener"
            className="hidden items-center gap-0.5 text-small text-fg-muted underline-offset-4 hover:underline sm:inline-flex"
          >
            {PROVIDER_CREDIT}
            <ArrowUpRight size={13} className="opacity-60" aria-hidden="true" />
          </a>
        </div>
        <div className="flex items-center gap-1">
          {/* On a phone the name already leads home, and the wallet control needs the room. */}
          {showNewQuestion && (
            <Link
              href={href("/")}
              className="hidden rounded-control px-3 py-1.5 text-small font-medium whitespace-nowrap text-fg-muted transition-motion hover:bg-surface-2 hover:text-fg sm:inline-block"
            >
              New question
            </Link>
          )}
          <ThemeToggle />
          <WalletButton />
          <AccountButton />
        </div>
      </div>
    </header>
  );
}
