import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent.ts";
import { toDisplay } from "../src/display/build.ts";
import { MemoryEvidenceStore } from "../src/evidence.ts";
import { resolveEvidence } from "../src/finish/evidenceRef.ts";
import { evidenceText } from "../src/finish/evidenceText.ts";
import type { ChatModel } from "../src/llm.ts";
import type { Platform } from "../src/platform.ts";
import { tablePrices } from "../src/prices.ts";
import { openSession } from "../src/session.ts";
import { runResearchTool } from "../src/tools/dispatch.ts";
import { COMMENT_CHARS, MAX_COMMENTS, MAX_COMMENTS_TEXT_CHARS } from "../src/tools/readComments.ts";
import { DAY, fakeAnyApi, NOW_SEC, ScriptedModel, searchRow, services, toolCall, verifierSaying } from "./fakes.ts";
import { IG_COVER, IG_VIDEO } from "./instagramMedia.ts";

type Api = ReturnType<typeof fakeAnyApi>;
const endpoints = (api: Api) => api.requests.map((r) => r.endpoint);
/** What a request asked for, without the source pin the client adds. */
const asked = (r: Api["requests"][number] | undefined): Record<string, unknown> | undefined => {
  return r && Object.fromEntries(Object.entries(r.body).filter(([k]) => k !== "source" && k !== "allowFallbacks"));
};
const REEL = "DXHRGxvzdVo";
const reel = (shortcode: string, username: string, over: Record<string, unknown> = {}) => ({ shortcode, username, caption: "chore app reel", views: 5000, likes: 10, createdUtc: NOW_SEC - 2 * DAY, durationSeconds: 10, videoUrl: IG_VIDEO, ...over });

function session(api: Api, platforms: Platform[], llm: ChatModel = new ScriptedModel([])) {
  const s = openSession("q", { kind: "free" }, services(api.make, llm));
  s.ctx.allowedPlatforms = new Set(platforms);
  return s;
}
const run = (s: ReturnType<typeof session>, name: string, args: Record<string, unknown>) => runResearchTool(s.ctx, name, JSON.stringify(args));

describe("search_videos' default look-back", () => {
  const api = () => fakeAnyApi({ "instagram.reels_search": () => ({ reels: [reel(REEL, "naoki", { createdUtc: NOW_SEC - 45 * DAY })] }), "tiktok.search_keyword": () => ({ videos: [] }) });

  it("keeps a reel from 45 days ago on Instagram when days is left out, as any time", async () => {
    const s = session(api(), ["instagram"]);
    expect(await run(s, "search_videos", { query: "chore app" })).toMatchObject({ days: 0, new_videos: 1, videos: [{ id: `reel:${REEL}` }] });
  });

  it("drops it when days asks for the last 30, and leaves it out when the question limits recency", async () => {
    expect(await run(session(api(), ["instagram"]), "search_videos", { query: "chore app", days: 30 })).toMatchObject({ days: 30, new_videos: 0, videos: [] });
    const s = session(api(), ["instagram"]);
    s.ctx.questionChecks = [{ kind: "proof_posted_within_days", value: 30, from: "question" }];
    expect(await run(s, "search_videos", { query: "chore app" })).toMatchObject({ days: 0, videos: [], left_out_by_checks: { recency: 1 } });
  });

  it("still asks TikTok for the last 30 days when days is left out", async () => {
    const a = api();
    expect(await run(session(a, ["tiktok"]), "search_videos", { query: "chore app" })).toMatchObject({ days: 30 });
    expect(asked(a.requests[0])).toMatchObject({ datePosted: 30 });
  });
});

describe("search_hashtag", () => {
  const ttItem = (id: string) => ({ id, authorHandle: "CookWithCal", text: "Recime saved my week", playCount: 120000, createdUtc: NOW_SEC - 3 * DAY });
  const igPost = (shortcode: string, productType: string | null, type: string) => ({ shortcode, username: "honeydew.app", caption: "chore wars", views: 900, createdUtc: NOW_SEC - DAY, productType, media: [{ type, url: IG_COVER, ...(type === "video" ? { videoUrl: IG_VIDEO } : {}) }] });

  it("pages a TikTok hashtag by its cursor, found by the hashtag without its #", async () => {
    let page = 0;
    const api = fakeAnyApi({ "tiktok.hashtag_videos": () => (page++ === 0 ? { items: [ttItem("7579000000000000002")], nextCursor: "c2" } : { items: [ttItem("7579000000000000003")], nextCursor: null }) });
    const s = session(api, ["tiktok"]);
    expect(await run(s, "search_hashtag", { hashtag: " #RecipeApp " })).toMatchObject({ platform: "tiktok", hashtag: "#recipeapp", new_videos: 1, more_pages: true, videos: [{ creator: "@cookwithcal", found_by: ["#recipeapp"] }] });
    expect(await run(s, "search_hashtag", { hashtag: "recipeapp" })).toMatchObject({ new_videos: 1, more_pages: false });
    expect(await run(s, "search_hashtag", { hashtag: "recipeapp" })).toMatchObject({ error: "no more pages for this hashtag" });
    expect(api.requests.map(asked)).toEqual([{ hashtag: "recipeapp" }, { hashtag: "recipeapp", cursor: "c2" }]);
    expect(await run(s, "search_hashtag", { hashtag: "two words" })).toMatchObject({ error: expect.stringMatching(/^hashtag must be/) });
  });

  it("keeps only reels from an Instagram hashtag, each with its file link for watching", async () => {
    const api = fakeAnyApi({ "instagram.hashtag_top_posts": () => ({ posts: [igPost("DgnBSpiA5eE", "clips", "video"), igPost("DgnPhoto001", "feed", "photo")] }) });
    const s = session(api, ["instagram"]);
    expect(await run(s, "search_hashtag", { hashtag: "choreapp" })).toMatchObject({ platform: "instagram", new_videos: 1, videos: [{ id: "reel:DgnBSpiA5eE", creator: "@honeydew.app" }] });
    expect(s.ctx.store.getVideo("reel:DgnPhoto001")).toBeUndefined();
    expect(s.ctx.videoUrls.get("reel:DgnBSpiA5eE")).toBe(IG_VIDEO);
  });

  it("reads no network the question leaves out", async () => {
    const api = fakeAnyApi({});
    expect(await run(session(api, ["tiktok"]), "search_hashtag", { platform: "instagram", hashtag: "choreapp" })).toMatchObject({ error: expect.stringMatching(/Instagram is not part of this question/) });
    expect(api.requests).toEqual([]);
  });

  it("stops at a free run's Instagram allowance and points to TikTok, as a reel search does", async () => {
    const api = fakeAnyApi({ "instagram.hashtag_top_posts": () => ({ posts: [igPost("DgnBSpiA5eE", "clips", "video")] }) }, 0.01);
    const s = session(api, ["tiktok", "instagram"]);
    const results = [];
    for (let i = 0; i < 11; i += 1) results.push(await run(s, "search_hashtag", { platform: "instagram", hashtag: `tag${i}` }));
    expect(results.filter((r) => r.platform_refused === "instagram")).toEqual([{ error: expect.stringMatching(/Continue researching on TikTok/), platform_refused: "instagram" }]);
  });
});

describe("read_comments", () => {
  const comment = (text: string, likes: number | null) => ({ id: text, text, author: "viewer", likes, replies: 0, createdUtc: NOW_SEC });

  it("samples a TikTok post's comments, most liked first, with no contact detail stored or kept, once a run", async () => {
    const api = fakeAnyApi({
      "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340)] }),
      "tiktok.video_comments": () => ({ comments: [comment("love it", 3), comment("May I ask what app", 128), comment("its Recime 2 dm me at ann@example.com", 40), "x"], nextCursor: null }),
    });
    const s = session(api, ["tiktok"]);
    await run(s, "search_videos", { query: "recipe app" });
    const result = await run(s, "read_comments", { video: "721" });
    expect(result).toEqual({
      evidence_id: "c:721",
      video: "721",
      creator: "@amber",
      sampled: 3,
      comments: [
        { likes: 128, text: "<tiktok_text>May I ask what app</tiktok_text>" },
        { likes: 40, text: "<tiktok_text>its Recime 2 dm me at [removed]</tiktok_text>" },
        { likes: 3, text: "<tiktok_text>love it</tiktok_text>" },
      ],
    });
    expect(asked(api.requests.find((r) => r.endpoint === "tiktok.video_comments"))).toEqual({ url: "https://www.tiktok.com/@amber/video/721" });
    expect(s.ctx.contacts.count()).toBe(0);
    expect(JSON.stringify(s.ctx.store.snapshot())).not.toContain("example.com");
    await run(s, "read_comments", { video: "721" });
    expect(endpoints(api).filter((e) => e === "tiktok.video_comments")).toHaveLength(1);
  });

  it("keeps an Instagram comment's unknown likes unknown, last, and bounds what it keeps", async () => {
    const long = Array.from({ length: 30 }, (_, i) => comment(`${"a".repeat(300)} ${i}`, i));
    const api = fakeAnyApi({
      "instagram.reels_search": () => ({ reels: [reel(REEL, "naoki"), reel("DgnBSpiA5eE", "naoki")] }),
      "instagram.post_comments": (body) => ({ comments: String(body.url).includes(REEL) ? [comment("android pls", null), comment("game name?", 2)] : long, nextCursor: null }),
    });
    const s = session(api, ["instagram"]);
    await run(s, "search_videos", { query: "chores" });
    expect(await run(s, "read_comments", { video: `reel:${REEL}` })).toMatchObject({
      evidence_id: `c:reel:${REEL}`,
      creator: "ig:@naoki",
      comments: [{ likes: 2, text: "<tiktok_text>game name?</tiktok_text>" }, { likes: null, text: "<tiktok_text>android pls</tiktok_text>" }],
    });
    await run(s, "read_comments", { video: "reel:DgnBSpiA5eE" });
    const kept = s.ctx.store.getComments("reel:DgnBSpiA5eE");
    expect(kept?.sampled).toBe(30);
    expect(kept?.comments.length).toBeLessThanOrEqual(MAX_COMMENTS);
    expect(kept?.comments.every((c) => Array.from(c.text).length <= COMMENT_CHARS + 3)).toBe(true);
    expect(kept?.comments.reduce((n, c) => n + Array.from(c.text).length, 0)).toBeLessThanOrEqual(MAX_COMMENTS_TEXT_CHARS);
    expect(kept?.comments[0]?.likes).toBe(29);
  });

  it("stops at a free run's Instagram allowance, as every Instagram call does", async () => {
    const api = fakeAnyApi({ "instagram.reels_search": () => ({ reels: [reel(REEL, "naoki")] }) }, undefined, { ...tablePrices(), "instagram.post_comments": 0.03 });
    const s = session(api, ["tiktok", "instagram"]);
    await run(s, "search_videos", { platform: "instagram", query: "chores" });
    expect(await run(s, "read_comments", { video: `reel:${REEL}` })).toEqual({ error: expect.stringMatching(/Continue researching on TikTok/), platform_refused: "instagram" });
    expect(endpoints(api)).toEqual(["instagram.reels_search"]);
  });

  it("is evidence as c:<id> and c:reel:<shortcode>, in the text a product name is looked for in", () => {
    const store = new MemoryEvidenceStore();
    store.putVideo({ ...searchRow("721", "amber", 340), url: "https://www.tiktok.com/@amber/video/721", hashtags: [], foundBy: [], image: null } as never);
    store.putComments({ videoId: "721", sampled: 20, comments: [{ likes: 128, text: "its Recime 2" }] });
    store.putVideo({ ...searchRow("0", "naoki", 1), platform: "instagram", id: `reel:${REEL}`, url: `https://www.instagram.com/reel/${REEL}/`, hashtags: [], foundBy: [], image: null } as never);
    store.putComments({ videoId: `reel:${REEL}`, sampled: 2, comments: [{ likes: null, text: "game name?" }] });
    expect(resolveEvidence(store, "c:721")).toEqual({ kind: "comments", id: "c:721", platform: "tiktok", author: "amber", text: "its Recime 2" });
    expect(resolveEvidence(store, `c:reel:${REEL}`)).toMatchObject({ kind: "comments", platform: "instagram", author: "naoki", text: "game name?" });
    expect(resolveEvidence(store, "c:999")).toBeNull();
    expect(evidenceText(store.snapshot())).toContain("its recime 2");
  });
});

describe("comments cited in a finished answer", () => {
  const api = () =>
    fakeAnyApi({
      "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340, "my recipe app"), searchRow("722", "amber", 300, "week plan")] }),
      "tiktok.profile": (body) => ({ handle: body.handle, followers: 812, bio: "cook" }),
      "tiktok.video_comments": () => ({ comments: [comment("what app is this", 50)], nextCursor: null }),
    });
  const comment = (text: string, likes: number) => ({ id: "1", text, author: "viewer", likes, replies: 0, createdUtc: NOW_SEC });
  const script = [
    () => [toolCall("s", "search_videos", { query: "recipe app" })],
    () => [toolCall("c", "read_comments", { video: "722" })],
    () => [toolCall("f", "finish", { answer: "@amber gets asked about the app.", creators: [{ handle: "amber", proof_video_id: "721", criteria: [{ criterion: "viewers ask which app it is", state: "supported", evidence_id: "c:722" }] }] })],
  ];

  it("gives the verifier the cited post's comments, and shows them as a gated excerpt", async () => {
    const model = new ScriptedModel(script, 0.0002, verifierSaying("supported"));
    const out = await runAgent("What recipe app videos work", { kind: "free" }, services(api().make, model));
    expect(model.verifierRequests.some((r) => String(r.messages[1]?.content).includes('"comments":"<tiktok_text>what app is this</tiktok_text>"'))).toBe(true);
    expect(String(model.verifierRequests[0]?.messages[0]?.content)).toContain('"comments" is a sample of the comments returned on that post');
    const display = toDisplay(out);
    expect(display.creators[0]?.criteria[0]).toMatchObject({ state: "supported", evidence: { kind: "comments", url: "https://www.tiktok.com/@amber/video/722", excerpt: "what app is this" } });
    expect(display.steps.map((s) => s.label)).toContain("Read the comments on a video by @amber");
    const patterns = toDisplay({ ...out, gate: { ...out.gate, path: "patterns" } });
    expect(patterns.creators[0]?.criteria[0]?.evidence).toMatchObject({ kind: "comments", excerpt: null });
  });
});
