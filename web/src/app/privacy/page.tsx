import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { viewerId } from "@/auth/session";
import { walletState } from "@/auth/tier";
import { WalletProvider } from "@/auth/WalletState";
import { Header } from "@/components/Header";
import { PRODUCT_NAME } from "@/lib/brand";

export const metadata: Metadata = { title: `Privacy Policy - ${PRODUCT_NAME}` };

const SUPPORT_EMAIL = "support@getanyapi.com";
const ANYAPI_PRIVACY_URL = "https://getanyapi.com/privacy";
const LINK = "text-accent-text underline underline-offset-4";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-h3 font-semibold">{title}</h2>
      <div className="mt-2 space-y-2 text-fg-muted">{children}</div>
    </section>
  );
}

/** Rendered on request like every other page: the header's account and wallet controls read Clerk and wallet state at render time. */
export default async function PrivacyRoute() {
  await connection();
  const wallet = await walletState(await viewerId());
  return (
    <WalletProvider state={wallet}>
      <Suspense fallback={null}>
        <Header showNewQuestion />
      </Suspense>
      <main className="mx-auto max-w-2xl px-4 pt-12 pb-24 sm:px-6 sm:pt-16">
        <h1 className="text-display font-semibold">Privacy Policy</h1>
        <p className="mt-3 text-lead text-fg-muted">
          {PRODUCT_NAME} is operated by AnyAPI. This page says what {PRODUCT_NAME} collects and how it is used.
        </p>
        <Section title="Account information">
          <p>
            Sign-in is handled by Clerk. We receive your email address, and your name and profile picture if you sign in with
            Google. We use them to count your daily free questions, show you the questions you asked, and link an AnyAPI wallet
            if you choose to connect one.
          </p>
        </Section>
        <Section title="Questions and answers">
          <p>
            Free questions and their finished answers are public on {PRODUCT_NAME}, without your name or email attached. You can
            remove a question you asked at any time.
          </p>
          <p>Questions asked with a connected AnyAPI wallet are private to your account.</p>
        </Section>
        <Section title="AnyAPI wallet connection">
          <p>
            When you connect your AnyAPI wallet, we store an encrypted access token so we can run research and check your
            balance on your behalf, within any spending limit you set when you connect. You can disconnect at any time from the
            header here or on AnyAPI.
          </p>
        </Section>
        <Section title="Public creator data">
          <p>
            To answer your question, research reads publicly available TikTok and Instagram profiles and videos. Contact details from public
            creator bios are hidden on public pages and shown only to signed-in users with a connected AnyAPI wallet.
          </p>
        </Section>
        <Section title="Contact and deletion">
          <p>
            For questions or to ask us to delete your data, email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className={LINK}>
              {SUPPORT_EMAIL}
            </a>
            . AnyAPI&apos;s own{" "}
            <a href={ANYAPI_PRIVACY_URL} className={LINK}>
              privacy policy
            </a>{" "}
            also applies.
          </p>
        </Section>
      </main>
    </WalletProvider>
  );
}
