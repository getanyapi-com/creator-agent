import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Instrument Sans, the app's typeface, in the weights the social preview sets. The image renderer reads WOFF but
 * not the WOFF2 the page's variable font ships, so these come from the static package; next.config.ts traces them
 * into the standalone build.
 */
export const SOCIAL_FONT_FILES = { 500: "instrument-sans-latin-500-normal.woff", 600: "instrument-sans-latin-600-normal.woff" } as const;

const FONT_DIR = path.join(process.cwd(), "node_modules/@fontsource/instrument-sans/files");

export async function readSocialFonts() {
  return Promise.all(
    Object.entries(SOCIAL_FONT_FILES).map(async ([weight, file]) => ({
      name: "Instrument Sans",
      data: await readFile(path.join(FONT_DIR, file)),
      weight: Number(weight) as 500 | 600,
      style: "normal" as const,
    })),
  );
}
