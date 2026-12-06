import { expect, test } from "vitest";
import { toThread } from "@/data/adapter";
import { feedItem } from "@/data/fixtures";
import type { DisplayRun } from "@/server/live/displayTypes";
import { saveMedia } from "@/server/live/media";
import { readRun } from "@/server/liveRun";
import { seedRun } from "./seed";

// Phase 3 of TikTok + Instagram Reels (2026-12-06): one handle on both networks is two creators, from the thread's sections
// to the saved avatars and covers; a run saved before Instagram has no platform anywhere and reads as TikTok's.
const REEL = "DXHRGxvzdVo";
const video = (id: string, platform: "tiktok" | "instagram" | undefined, cdn: string) => ({
  id,
  ...(platform ? { platform } : {}),
  url: platform === "instagram" ? `https://www.instagram.com/reel/${REEL}/` : `https://www.tiktok.com/@samehandle/video/${id}`,
  creator: "samehandle",
  views: 900,
  likes: 1,
  postedUtc: 1,
  daysAgo: 2,
  region: null,
  paidLabel: false,
  caption: null,
  note: [],
  imageUrl: `${cdn}/${id.replace(":", "-")}.jpg`,
});
const creator = (platform: "tiktok" | "instagram" | undefined, followers: number, proof: ReturnType<typeof video>) => ({
  handle: "samehandle",
  ...(platform ? { platform } : {}),
  profileUrl: platform === "instagram" ? "https://www.instagram.com/samehandle/" : "https://www.tiktok.com/@samehandle",
  avatarUrl: `${proof.imageUrl}.avatar`,
  followers,
  usualViews: 100,
  postsSampled: 5,
  bestRecentViews: 900,
  proofVsUsualRatio: 9,
  postsPerWeek: 1,
  paidLabelShare: 0,
  hasPublicEmail: false,
  proofVideo: proof,
  criteria: [],
});
const base = { question: "q", answer: [], criteriaLine: null, videos: [], patterns: [], assumptions: [], limits: null, limitsSentences: [], budgetNote: null, finishedBy: "model", steps: [], gate: "model" };
const cost = { limitUsd: 0.1, dataUsd: 0, modelUsd: 0, totalUsd: 0, dataCalls: 0, modelTurns: 0, wallMs: 0 };

const tiktok = creator("tiktok", 1000, video("7001", "tiktok", "https://p16-sign.tiktokcdn-us.com"));
const instagram = creator("instagram", 50_000, video(`reel:${REEL}`, "instagram", "https://scontent.cdninstagram.com"));
const both = {
  ...base,
  cost,
  creators: [tiktok, instagram],
  // The core wrote the Instagram creator's section first.
  sections: [
    { kind: "best", heading: "Best", reason: null, creators: [instagram], videos: [], videoIds: [] },
    { kind: "group", heading: "Also", reason: null, creators: [tiktok], videos: [], videoIds: [] },
  ],
  // A reel a pattern names by id only.
  patterns: [{ text: "Reels", videoIds: ["reel:Other_123"] }],
  notFound: ["gone", "gone"],
  notFoundByPlatform: [
    { handle: "gone", platform: "tiktok" },
    { handle: "gone", platform: "instagram" },
  ],
} as unknown as DisplayRun;

test("the same handle on TikTok and Instagram stays two creators in sections, saved images and the feed", async () => {
  const thread = toThread({ id: "t", askedAt: null, tier: "free", walletStop: null, display: both, media: (name) => `/m/${name}` });
  expect(thread.sections.map((s) => s.creators.map((c) => [c.platform, c.followers, c.avatarUrl, c.proof?.thumbnailUrl]))).toEqual([
    [["instagram", 50_000, "/m/avatar-ig-samehandle", `/m/video-ig-${REEL}`]],
    [["tiktok", 1000, "/m/avatar-samehandle", "/m/video-7001"]],
  ]);
  expect(thread.patterns[0]?.videos.map((v) => [v.platform, v.url, v.thumbnailUrl])).toEqual([["instagram", "https://www.instagram.com/reel/Other_123/", "/m/video-ig-Other_123"]]);
  expect(thread.notFoundByPlatform).toEqual([
    { handle: "gone", platform: "tiktok" },
    { handle: "gone", platform: "instagram" },
  ]);
  expect(feedItem(thread).creators.map((c) => [c.handle, c.platform])).toEqual([
    ["samehandle", "tiktok"],
    ["samehandle", "instagram"],
  ]);

  const id = "4b4b4b4b4b4b";
  await seedRun({ id, status: "done", display: both });
  globalThis.fetch = async () => new Response("jpeg", { headers: { "content-type": "image/jpeg" } });
  await saveMedia(id, both);
  expect(Object.keys((await readRun(id, null))?.media ?? {}).sort()).toEqual(["avatar-ig-samehandle", "avatar-samehandle", `video-7001`, `video-ig-${REEL}`].sort());
});

test("a run saved before Instagram reads as TikTok's, under the image names it was saved with", () => {
  const legacyCreator = creator(undefined, 1000, video("7001", undefined, "https://p16-sign.tiktokcdn-us.com"));
  const legacy = {
    ...base,
    cost,
    creators: [legacyCreator],
    sections: [{ kind: "best", heading: "Best", reason: null, creators: [legacyCreator], videos: [], videoIds: [] }],
    patterns: [{ text: "Hooks", videoIds: ["7002"] }],
    notFound: ["gone"],
  } as unknown as DisplayRun;
  const thread = toThread({ id: "t", askedAt: null, tier: "free", walletStop: null, display: legacy, media: (name) => `/m/${name}` });
  const shown = thread.sections[0]?.creators[0];
  expect([shown?.platform, shown?.avatarUrl, shown?.proof?.platform, shown?.proof?.thumbnailUrl]).toEqual(["tiktok", "/m/avatar-samehandle", "tiktok", "/m/video-7001"]);
  expect(thread.patterns[0]?.videos.map((v) => [v.platform, v.url, v.thumbnailUrl])).toEqual([["tiktok", "https://www.tiktok.com/video/7002", "/m/video-7002"]]);
  expect(thread.notFoundByPlatform).toEqual([{ handle: "gone", platform: "tiktok" }]);
});
