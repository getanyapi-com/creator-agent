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

test("a thread saved before home countries renders as before: no country beside the followers", () => {
  expect(saved.creators.every((c) => c.homeCountry === undefined)).toBe(true);
  const creator = firstCreator(saved);
  expect(creator.homeCountry).toBeNull();
  expect(tile(creator)).toMatch(/ followers<\/p>/);
  expect(tile(creator)).not.toMatch(/followers · /);
});

test("a creator's home country shows by name beside the follower count, on the tile and in the watch sidebar", () => {
  const withCountry = { ...saved, creators: saved.creators.map((c, i) => (i === 0 ? { ...c, homeCountry: "CA" } : c)) };
  const creator = firstCreator(withCountry);
  expect(creator.homeCountry).toBe("CA");
  expect(tile(creator)).toContain("· Canada");
  expect(header(creator)).toContain("followers · Canada");
  expect(tile(firstCreator({ ...saved, creators: saved.creators.map((c, i) => (i === 0 ? { ...c, homeCountry: "GB" } : c)) }))).toContain("· UK");
  expect(header(firstCreator(saved))).not.toContain("· ");
});

// On a desktop tile "usually N views" wrapped onto a line of its own that began with the dot (2026-12-05).
test("no line of the tile's figures starts with the dot: followers and country on one line, usual views on the next", () => {
  const creator = firstCreator({ ...saved, creators: saved.creators.map((c, i) => (i === 0 ? { ...c, homeCountry: "AE" } : c)) });
  const html = tile(creator);
  expect(html).toMatch(/<p class="truncate" title="[\d,.K]+ followers · United Arab Emirates">[\d,.K]+ followers · United Arab Emirates<\/p>/);
  expect(html).toMatch(/<p class="truncate">usually [\d.,K]+ views<\/p>/);
  expect(html).not.toMatch(/>\s*·/);
});
