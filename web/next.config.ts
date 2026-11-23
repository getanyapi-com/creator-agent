import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The image runs the self-contained server Next writes to .next/standalone (lurk's next.config.ts).
  output: "standalone",
  // The brand images read the light colour tokens and the social preview's font from disk (src/brand/tokenColors.ts, socialFonts.ts).
  outputFileTracingIncludes: {
    "/brand/*": ["./src/styles/tokens.css", "./node_modules/@fontsource/instrument-sans/files/instrument-sans-latin-{500,600}-normal.woff"],
  },
  // The floating dev badge would cover page content in dev screenshots; the dev bar is the dev UI.
  devIndicators: false,
  // Hosts other than localhost the dev server is opened at; without them Next blocks its dev scripts there and the page never hydrates.
  allowedDevOrigins: (process.env.ALLOWED_DEV_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin !== ""),
};

export default nextConfig;
