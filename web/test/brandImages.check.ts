import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { LOGOS } from "@/brand/logos";
import { figureSvg, imagePaint, tileSvg } from "@/brand/markImage";
import { oklchToHex } from "@/brand/oklch";
import { lightColors, TOKENS_FILE } from "@/brand/tokenColors";

test("an oklch colour converts to the sRGB hex CSS Color 4 gives it", () => {
  // CSS Color 4's own worked value: sRGB red is oklch(0.628 0.2577 29.23).
  expect(oklchToHex("oklch(0.628 0.2577 29.23)")).toBe("#ff0000");
  expect(oklchToHex("oklch(1 0 0)")).toBe("#ffffff");
});

test("every mascot's image finds each colour it uses in tokens.css, references followed", async () => {
  const css = await readFile(TOKENS_FILE, "utf8");
  for (const logo of LOGOS) {
    const paint = await imagePaint(logo);
    for (const token of logo.tokens) expect(paint(token)).toMatch(/^#[0-9a-f]{6}$/);
    // --mark-tile is var(--accent): it must come out as the accent itself.
    expect(paint("mark-tile")).toBe(lightColors(css, ["accent"]).accent);
  }
});

test("every mascot's face and figure draw as standalone SVG with the attribute names SVG uses", async () => {
  for (const logo of LOGOS) {
    const paint = await imagePaint(logo);
    const tile = tileSvg(logo, paint, 32, true);
    const figure = figureSvg(logo, paint, 400, 400);
    expect(tile).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="32" height="32" viewBox="0 0 32 32">/);
    expect(figure).toMatch(new RegExp(`^<svg xmlns="http://www\\.w3\\.org/2000/svg" width="400" height="400" viewBox="${logo.figureViewBox}">`));
    for (const svg of [tile, figure]) expect(svg).not.toMatch(/\s(?!viewBox=|pathLength=)[a-z]+[A-Z]\w*=|view-box|path-length|class=|var\(/);
  }
});
