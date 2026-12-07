import { describe, expect, it } from "vitest";
import { MemoryContactStore } from "../src/contactStore.ts";
import { stripContacts } from "../src/contacts.ts";
import { pageLink } from "../src/display/links.ts";
import { ENDPOINTS, FLAMINGO, type Endpoint } from "../src/endpoints.ts";
import { MemoryEvidenceStore, type CommentsRow, type EvidenceSnapshot, type VideoRow } from "../src/evidence.ts";
import { extractSlideUrls, hashtagListRows, photoListRows, toHashtagVideoRow, toPhotoPostRow, toVideoRow } from "../src/ingest.ts";
import { instagramHashtagRows, toInstagramHashtagRow } from "../src/ingestInstagram.ts";
import { videoUrl } from "../src/platform.ts";
import { readPublishedPrices } from "../src/prices.ts";
import { canonicalCalls } from "../src/tools/canonical.ts";
import { FINISH_TOOL, RESEARCH_TOOLS } from "../src/tools/schemas.ts";
import { recordingStore } from "../src/tools/traced.ts";
import { cleanText } from "../src/untrusted.ts";
import { toolCall } from "./fakes.ts";
import { IG_COVER, IG_REEL, IG_VIDEO } from "./instagramMedia.ts";

const SLIDE = (n: number): string => `https://p16-sign-va.tiktokcdn.com/tos-maliva-i-photomode-us/${n}~tplv-photomode-image.jpeg?x-expires=1796600000&x-signature=s${n}`;
const PHOTO_ID = "7580000000000000001";
const PHOTO_URL = `https://www.tiktok.com/@mealprepmia/photo/${PHOTO_ID}`;

/** A `tiktok.search_photos` post, shaped as the live answer on 2026-12-06. */
const photoPost = {
  id: PHOTO_ID,
  author: "MealPrepMia",
  title: "5 apps that plan my week",
  caption: "save this #mealprep #recipeapp dm ann@example.com",
  createdUtc: 1796500000,
  views: 41200,
  likes: 3100,
  comments: 88,
  shares: 140,
  saves: 900,
  hashtags: ["mealprep", "recipeapp"],
  images: [{ image: SLIDE(1), width: 1080, height: 1440 }, { image: "https://example.com/x.jpeg" }, { image: SLIDE(2) }],
};

describe("published prices for the new and moved endpoints", () => {
  it("reads tiktok.video on its current source as optional, as every new endpoint is", () => {
    expect(ENDPOINTS["tiktok.video"]).toEqual({ source: FLAMINGO, priceUsd: 0.00028, optional: true });
    const added: Endpoint[] = ["tiktok.hashtag_videos", "instagram.hashtag_top_posts", "tiktok.video_comments", "instagram.post_comments", "tiktok.search_photos", "tiktok.photos"];
    for (const e of added) expect(ENDPOINTS[e].optional).toBe(true);
  });

  it("starts a run when tiktok.video's source is not published, with that endpoint unavailable", async () => {
    const catalog = async (input: string | URL | Request): Promise<Response> => {
      const endpoint = String(input).split("/v1/apis/")[1] as Endpoint;
      const lanes = endpoint === "tiktok.video" ? [] : [{ source: { id: ENDPOINTS[endpoint].source }, pricing: { maxUsd: ENDPOINTS[endpoint].priceUsd } }];
      return new Response(JSON.stringify({ lanes }));
    };
    const prices = await readPublishedPrices("k", catalog);
    expect(prices["tiktok.video"]).toBeNull();
    expect(prices["tiktok.profile"]).toBe(ENDPOINTS["tiktok.profile"].priceUsd);
  });
});

describe("a photo slideshow stays one across listings", () => {
  const listed = (contacts: MemoryContactStore): VideoRow => {
    const row = toVideoRow({ id: PHOTO_ID, author: "mealprepmia", views: 50000, caption: "" }, "profile", contacts);
    if (row === null) throw new Error("listing row dropped");
    return row;
  };
  const photo = (contacts: MemoryContactStore): VideoRow => {
    const got = toPhotoPostRow(photoPost, "q", contacts);
    if (got === null) throw new Error("photo row dropped");
    return got.row;
  };

  it("keeps the photo kind and link when a profile's listing reads it after the photo search", () => {
    const contacts = new MemoryContactStore();
    const store = new MemoryEvidenceStore();
    store.putVideo(photo(contacts));
    const merged = store.putVideo(listed(contacts));
    expect(merged).toMatchObject({ kind: "photo", url: PHOTO_URL, views: 50000, foundBy: ["q", "profile"] });
  });

  it("turns a post first listed as a video into a photo slideshow with its photo link", () => {
    const contacts = new MemoryContactStore();
    const store = new MemoryEvidenceStore();
    expect(store.putVideo(listed(contacts)).url).toBe(`https://www.tiktok.com/@mealprepmia/video/${PHOTO_ID}`);
    const merged = store.putVideo(photo(contacts));
    expect(merged).toMatchObject({ kind: "photo", url: PHOTO_URL });
  });
});

describe("hashtag and photo listings into evidence", () => {
  it("reads a tiktok.hashtag_videos item, found by its hashtag, keeping no video file link", () => {
    const contacts = new MemoryContactStore();
    const item = { id: "7579000000000000002", url: "https://www.tiktok.com/@cookwithcal/video/7579000000000000002", authorHandle: "CookWithCal", text: "Recime saved my week ann@example.com", playCount: 120000, likeCount: 9100, commentCount: 340, shareCount: 210, collectCount: 1500, createdUtc: 1796400000, durationSeconds: 21, hashtags: ["recipeapp"], image: SLIDE(9), videoUrl: "https://v16.tokcdn.com/x.mp4" };
    expect(hashtagListRows({ items: [item, 3, null] })).toEqual([item]);
    const row = toHashtagVideoRow(item, "recipeapp", contacts);
    expect(row).toEqual({
      id: item.id, author: "cookwithcal", url: "https://www.tiktok.com/@cookwithcal/video/7579000000000000002",
      views: 120000, likes: 9100, comments: 340, shares: 210, saves: 1500, createdUtc: 1796400000,
      region: null, paidLabel: null, isPinned: null, durationSeconds: 21,
      caption: "Recime saved my week [removed]", hashtags: ["recipeapp"], foundBy: ["#recipeapp"], image: SLIDE(9),
    });
    expect(contacts.snapshot().cookwithcal?.[0]).toMatchObject({ kind: "email", source: "caption" });
  });

  it("reads a tiktok.search_photos post as a slideshow with its title and caption, and only media-host slides", () => {
    const contacts = new MemoryContactStore();
    expect(photoListRows({ posts: [photoPost, "x"] })).toEqual([photoPost]);
    const got = toPhotoPostRow(photoPost, "meal plan app", contacts);
    expect(got?.slideUrls).toEqual([SLIDE(1), SLIDE(2)]);
    expect(got?.row).toMatchObject({
      kind: "photo", id: PHOTO_ID, author: "mealprepmia", url: PHOTO_URL, image: SLIDE(1),
      caption: "5 apps that plan my week - save this #mealprep #recipeapp dm [removed]",
      views: 41200, saves: 900, durationSeconds: null, region: null, paidLabel: null, isPinned: null, foundBy: ["meal plan app"],
    });
    expect(toPhotoPostRow({ ...photoPost, title: undefined, images: [] }, null, contacts)?.row).toMatchObject({ caption: "save this #mealprep #recipeapp dm [removed]", image: null });
    expect(toPhotoPostRow({ ...photoPost, author: "a" }, null, contacts)).toBeNull();
  });

  it("reads the slide links of a tiktok.photos answer in order", () => {
    expect(extractSlideUrls({ id: PHOTO_ID, images: [{ image: SLIDE(3) }, { image: "javascript:alert(1)" }, { image: SLIDE(4) }, 5] })).toEqual([SLIDE(3), SLIDE(4)]);
    expect(extractSlideUrls(null)).toEqual([]);
  });

  it("admits only reels from an Instagram hashtag's top posts", () => {
    const contacts = new MemoryContactStore();
    const post = { shortcode: IG_REEL.shortcode, username: "honeydew.app", caption: "chore wars", views: IG_REEL.views, likes: IG_REEL.likes, comments: IG_REEL.comments, createdUtc: IG_REEL.createdUtc };
    const reelMedia = [{ type: "video", url: IG_COVER, videoUrl: IG_VIDEO }];
    expect(instagramHashtagRows({ posts: [post, null] })).toEqual([post]);
    const clip = toInstagramHashtagRow({ ...post, productType: "clips", media: reelMedia }, "choreapp", contacts);
    expect(clip).toMatchObject({ videoUrl: IG_VIDEO, row: { platform: "instagram", id: `reel:${IG_REEL.shortcode}`, url: `https://www.instagram.com/reel/${IG_REEL.shortcode}/`, foundBy: ["#choreapp"], image: IG_COVER } });
    expect(toInstagramHashtagRow({ ...post, productType: null, media: reelMedia }, "choreapp", contacts)?.row.id).toBe(`reel:${IG_REEL.shortcode}`);
    const photo = [{ type: "photo", url: IG_COVER }];
    for (const productType of ["feed", "carousel_container", null]) expect(toInstagramHashtagRow({ ...post, productType, media: photo }, "choreapp", contacts)).toBeNull();
    expect(toInstagramHashtagRow({ ...post, productType: "carousel_container", media: [...photo, ...reelMedia] }, "choreapp", contacts)).toBeNull();
    expect(toInstagramHashtagRow(post, "choreapp", contacts)).toBeNull();
  });
});

describe("sampled comments in evidence", () => {
  const row: CommentsRow = { videoId: "reel:DgnBSpiA5eE", sampled: 24, comments: [{ likes: null, text: "game name?" }, { likes: 128, text: "May I ask what app" }] };

  it("stores and reads them by post, names them c:<id> in a tool call, and keeps unknown likes unknown", () => {
    const store = new MemoryEvidenceStore();
    const fetched = new Set<string>();
    const step = recordingStore(store, fetched);
    step.putComments(row);
    step.putComments({ videoId: "7579000000000000002", sampled: 20, comments: [] });
    expect([...fetched]).toEqual(["c:reel:DgnBSpiA5eE", "c:7579000000000000002"]);
    expect(step.getComments("reel:DgnBSpiA5eE")).toEqual(row);
    expect(MemoryEvidenceStore.fromSnapshot(store.snapshot()).getComments("reel:DgnBSpiA5eE")?.comments[0]?.likes).toBeNull();
  });

  it("loads a run saved before comments without any", () => {
    const legacy: EvidenceSnapshot = { videos: [], creators: [], transcripts: [], watches: [] };
    const store = MemoryEvidenceStore.fromSnapshot(legacy);
    expect(store.getComments("1")).toBeUndefined();
    expect(store.snapshot().comments).toEqual([]);
  });
});

describe("photo links and comment ids survive cleaning; scraped links do not", () => {
  const args = (name: string, a: Record<string, unknown>) => JSON.parse(canonicalCalls([toolCall("c1", name, a)], RESEARCH_TOOLS).calls[0]?.function.arguments ?? "{}") as Record<string, unknown>;

  it("builds, shows and keeps a TikTok photo link", () => {
    expect(videoUrl("tiktok", "mealprepmia", PHOTO_ID, "photo")).toBe(PHOTO_URL);
    expect(videoUrl("instagram", "x", "reel:DgnBSpiA5eE", "photo")).toBe("https://www.instagram.com/reel/DgnBSpiA5eE/");
    expect(pageLink(PHOTO_URL)).toBe(PHOTO_URL);
    expect(pageLink(`https://www.tiktok.com/@mealprepmia/photos/${PHOTO_ID}`)).toBeNull();
    expect(stripContacts(`look at ${PHOTO_URL}`, "user").clean).toBe(`look at ${PHOTO_URL}`);
    expect(args("inspect_video", { video: PHOTO_URL }).video).toBe(PHOTO_URL);
  });

  it("keeps c:<digits> and c:reel:<shortcode> as evidence ids", () => {
    const finish = { answer: "x", creators: [{ handle: "ann", proof_video_id: PHOTO_ID, criteria: [{ criterion: "a", state: "met", evidence_id: `c:${PHOTO_ID}` }, { criterion: "b", state: "met", evidence_id: "c:reel:DX-1234567" }] }] };
    const out = JSON.parse(canonicalCalls([toolCall("f", "finish", finish)], [FINISH_TOOL]).calls[0]?.function.arguments ?? "{}") as typeof finish;
    expect(out.creators[0]?.criteria.map((c) => c.evidence_id)).toEqual([`c:${PHOTO_ID}`, "c:reel:DX-1234567"]);
  });

  it("still removes a photo link from scraped text", () => {
    const found: unknown[] = [];
    expect(cleanText(`more at ${PHOTO_URL}`, Infinity, (c) => found.push(...c))).toBe("more at [removed]");
    expect(found).toHaveLength(1);
  });
});
