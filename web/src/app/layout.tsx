import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import "@fontsource-variable/instrument-sans";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import "@/auth/clerk.css";
import { CLERK_APPEARANCE } from "@/auth/appearance";
import { ThemeScript } from "@/components/ThemeScript";
import { BrandHead } from "@/brand/BrandHead";
import { SOCIAL_ALT, SOCIAL_SIZE } from "@/brand/social";
import { DevBar } from "@/dev/DevBar";
import { DEV_TOOLS } from "@/dev/devTools";
import { DESCRIPTION, PRODUCT_NAME, PRODUCT_NAME_WITH_PROVIDER } from "@/lib/brand";
import { appUrl } from "@/server/config";

/** Read per request, so the social preview's absolute address follows the instance's APP_URL rather than the build's. */
export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(appUrl()),
    title: PRODUCT_NAME_WITH_PROVIDER,
    description: DESCRIPTION,
    icons: {
      icon: { url: "/brand/tab-icon.svg", type: "image/svg+xml" },
      apple: { url: "/brand/app-icon.png", sizes: "180x180", type: "image/png" },
    },
    openGraph: {
      title: PRODUCT_NAME_WITH_PROVIDER,
      description: DESCRIPTION,
      url: "/",
      siteName: PRODUCT_NAME_WITH_PROVIDER,
      type: "website",
      images: [{ url: "/brand/social.png", ...SOCIAL_SIZE, alt: SOCIAL_ALT, type: "image/png" }],
    },
    // The large card, which takes its title, description and image from Open Graph's.
    twitter: { card: "summary_large_image" },
  };
}

/** Clerk titles its forms with the application name set in Clerk; these keep the product's own name on them. */
const CLERK_LOCALIZATION = {
  signIn: { start: { title: `Sign in to ${PRODUCT_NAME}`, titleCombined: `Continue to ${PRODUCT_NAME}` } },
  signUp: { start: { title: `Create your ${PRODUCT_NAME} account`, titleCombined: `Continue to ${PRODUCT_NAME}` } },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // Sign-in and sign-up are this app's own pages; after either, Clerk returns to the redirect_url the page that sent the visitor put on the link.
    <ClerkProvider
      publishableKey={process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/"
      signUpFallbackRedirectUrl="/"
      appearance={CLERK_APPEARANCE}
      localization={CLERK_LOCALIZATION}
    >
      <html lang="en" suppressHydrationWarning>
        <head>
          <ThemeScript />
        </head>
        <body>
          <Suspense fallback={null}>
            <DevBar />
            {DEV_TOOLS && <BrandHead />}
          </Suspense>
          {children}
        </body>
      </html>
    </ClerkProvider>
  );
}
