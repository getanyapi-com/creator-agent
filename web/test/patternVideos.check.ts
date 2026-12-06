import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { toThread } from "@/data/adapter";
import { saveMedia } from "@/server/live/media";
import type { DisplayRun } from "@/server/live/displayTypes";
import { readRun } from "@/server/liveRun";
import { PatternRows, UNLABELLED_PATTERN } from "@/thread/PatternRows";
import { seedRun } from "./seed";

// Hosted thread e7e61e970eaf (2026-12-05): the videos only a pattern named showed as grey "On TikTok" tiles, with no cover,
// maker or views, because the display object carried no row for them.
const host = "https://p16-sign.tiktokcdn-us.com";
const row = (id: string, creator: string) => ({ id, url: `https://www.tiktok.com/@${creator}/video/${id}`, creator, views: 4200, likes: 1, postedUtc: 1, daysAgo: 3, region: "US", paidLabel: false, caption: "a hook", note: [], imageUrl: `${host}/${id}.jpeg` });
const display = {
  question: "What hooks work?",
  sections: [],
  creators: [],
  videos: [],
  patterns: [{ text: "Money hooks", videoIds: ["301", "302"], videos: [row("301", "maker.one"), row("302", "maker.two")] }],
  answer: [],
  assumptions: [],
  limitsSentences: [],
  notFound: [],
  steps: [],
  cost: { limitUsd: 0.1, totalUsd: 0, dataCalls: 0, modelTurns: 0, wallMs: 0 },
};

test("a video a pattern names carries its maker, views and cover like any other", async () => {
  const thread = toThread({ id: "t", askedAt: null, tier: "free", walletStop: null, display: display as unknown as DisplayRun, media: (name) => `/m/${name}` });
  expect(thread.patterns[0]?.videos.map((v) => [v.id, v.creator, v.views, v.thumbnailUrl])).toEqual([
    ["301", "maker.one", 4200, "/m/video-301"],
    ["302", "maker.two", 4200, "/m/video-302"],
  ]);

  const id = "3a3a3a3a3a3a";
  await seedRun({ id, status: "done", display });
  globalThis.fetch = async () => new Response("jpeg", { headers: { "content-type": "image/jpeg" } });
  await saveMedia(id, display as unknown as DisplayRun);
  expect((await readRun(id, null))?.media).toEqual({ "video-301": `/api/media/${id}/video-301.jpg`, "video-302": `/api/media/${id}/video-302.jpg` });
});

// Run a5 and hosted thread da7871e6b3f3 (2026-12-05) showed patterns titled with the bare word "Pattern".
test("a pattern without a label of its own says what is known, never a placeholder title", () => {
  const html = renderToStaticMarkup(createElement(PatternRows, { patterns: [{ text: "", videos: [] }] }));
  expect(html).toContain(UNLABELLED_PATTERN);
  expect(html).not.toContain(">Pattern<");
});
