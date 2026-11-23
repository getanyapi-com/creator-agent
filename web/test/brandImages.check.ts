import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { LOGOS } from "@/brand/logos";
import { imageColors, markSvg, tileSvg } from "@/brand/markImage";
import { oklchToHex } from "@/brand/oklch";
import { lightColors, TOKENS_FILE } from "@/brand/tokenColors";

test("an oklch colour converts to the sRGB hex CSS Color 4 gives it", () => {
  // CSS Color 4's own worked value: sRGB red is oklch(0.628 0.2577 29.23).
  expect(oklchToHex("oklch(0.628 0.2577 29.23)")).toBe("#ff0000");
  expect(oklchToHex("oklch(1 0 0)")).toBe("#ffffff");
});

test("the drawn images find every colour they use in tokens.css, references followed", async () => {
  const colors = await imageColors();
  for (const value of Object.values(colors)) expect(value).toMatch(/^#[0-9a-f]{6}$/);
  // --mark-tile is var(--accent): it must come out as the accent itself.
  expect(colors.tile).toBe(lightColors(await readFile(TOKENS_FILE, "utf8"), ["accent"]).accent);
});

test("every logo draws as standalone SVG with the attribute names SVG uses", async () => {
  const colors = await imageColors();
  for (const logo of LOGOS) {
    for (const svg of [tileSvg(logo, colors, 32, true), markSvg(logo, colors, 32)]) {
      expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="32" height="32" viewBox="0 0 32 32">/);
      expect(svg).not.toMatch(/\s(?!viewBox=)[a-z]+[A-Z]\w*=|view-box|class=|var\(/);
    }
  }
});
