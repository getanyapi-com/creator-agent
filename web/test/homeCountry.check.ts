import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { WatchHeader } from "@/components/watch/WatchHeader";
import { toThread } from "@/data/adapter";
import type { CreatorView } from "@/data/types";
import type { DisplayRun } from "@/server/live/displayTypes";
import { CreatorTile } from "@/thread/CreatorTile";

/** A recorded answer from before home countries were looked up: its creators have no `homeCountry`. */
const saved = (JSON.parse(readFileSync(path.join(process.cwd(), "fixtures", "q02-claude-sub10k.json"), "utf8")) as { display: DisplayRun }).display;
const thread = (d: DisplayRun) => toThread({ id: "t", askedAt: null, tier: "free", walletStop: null, display: d, media: () => undefined });
const firstCreator = (d: DisplayRun): CreatorView => thread(d).sections.flatMap((s) => s.creators)[0]!;

const tile = (creator: CreatorView) => {
  const section = thread(saved).sections[0]!;
  return renderToStaticMarkup(createElement(CreatorTile, { creator, section, reveal: undefined, onReveal: () => undefined }));
};
const header = (creator: CreatorView) =>
  renderToStaticMarkup(createElement(WatchHeader, { item: { video: creator.proof!, creator, heading: "", reason: null }, index: 0, total: 1, onStep: () => undefined, onClose: () => undefined, closeRef: { current: null } }));

/** The country chip beside the tile's Followers label, or null when the tile has none. */
const countryChip = (html: string) => /<span class="shrink-0">Followers<\/span>(<span[^>]*>([^<]*)<\/span>)?<\/p>/.exec(html)?.[2] ?? null;

test("a thread saved before home countries renders as before: no country beside the followers", () => {
  expect(saved.creators.every((c) => c.homeCountry === undefined)).toBe(true);
  const creator = firstCreator(saved);
  expect(creator.homeCountry).toBeNull();
  expect(tile(creator)).toContain('<span class="shrink-0">Followers</span></p>');
  expect(countryChip(tile(creator))).toBeNull();
});

test("a creator's home country shows by name beside the follower count, on the tile and in the watch sidebar", () => {
  const withCountry = { ...saved, creators: saved.creators.map((c, i) => (i === 0 ? { ...c, homeCountry: "CA" } : c)) };
  const creator = firstCreator(withCountry);
  expect(creator.homeCountry).toBe("CA");
  expect(countryChip(tile(creator))).toBe("Canada");
  expect(header(creator)).toContain("followers · Canada");
  expect(countryChip(tile(firstCreator({ ...saved, creators: saved.creators.map((c, i) => (i === 0 ? { ...c, homeCountry: "GB" } : c)) })))).toBe("UK");
  expect(header(firstCreator(saved))).not.toContain("· ");
});

// On a desktop tile "usually N views" wrapped onto a line of its own that began with the dot (2026-12-05).
test("no line of the tile's figures starts with the dot: the country is a chip by the followers, usual views a figure of their own", () => {
  const creator = firstCreator({ ...saved, creators: saved.creators.map((c, i) => (i === 0 ? { ...c, homeCountry: "AE" } : c)) });
  const html = tile(creator);
  expect(html).toContain('title="United Arab Emirates">United Arab Emirates</span>');
  expect(html).toMatch(/<p[^>]*>[\d.,K]+<\/p><p[^>]*><span class="shrink-0">Usual<\/span><\/p>/);
  expect(html).not.toMatch(/>\s*·/);
});
