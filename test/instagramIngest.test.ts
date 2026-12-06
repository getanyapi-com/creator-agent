import { describe, expect, it } from "vitest";
import { AnyApiClient, type FetchFn } from "../src/anyapi.ts";
import { Allowance, Budget } from "../src/budget.ts";
import { MemoryContactStore } from "../src/contactStore.ts";
import { ENDPOINTS } from "../src/endpoints.ts";
import { MemoryEvidenceStore, type EvidenceSnapshot } from "../src/evidence.ts";
import { toCreatorRow, toVideoRow } from "../src/ingest.ts";
import { instagramListRows, toInstagramCreatorRow, toInstagramReelRow } from "../src/ingestInstagram.ts";
import { FREE_IG_BUDGET_USD } from "../src/limits.ts";
import { tablePrices } from "../src/prices.ts";
import { IG_AVATAR, IG_COVER, IG_REEL, IG_VIDEO } from "./instagramMedia.ts";

const REEL_ID = `reel:${IG_REEL.shortcode}`;
const reelBase = { shortcode: IG_REEL.shortcode, caption: "Matcha at dawn, booking: ann@example.com", hashtags: ["matcha"], createdUtc: IG_REEL.createdUtc, durationSeconds: IG_REEL.durationSeconds, likes: IG_REEL.likes, comments: IG_REEL.comments };

describe("Instagram reels into evidence", () => {
  it("reads a search row, a profile's reel and one post alike", () => {
    const contacts = new MemoryContactStore();
    const search = toInstagramReelRow({ ...reelBase, username: "NatGeo", thumbnail: IG_COVER, videoUrl: IG_VIDEO, views: IG_REEL.views, reshares: 12 }, "q", contacts);
    const listed = toInstagramReelRow({ ...reelBase, username: "natgeo", views: IG_REEL.views, media: [{ type: "video", url: IG_COVER, videoUrl: IG_VIDEO }] }, null, contacts);
    const post = toInstagramReelRow({ ...reelBase, owner: "natgeo", displayUrl: IG_COVER, videoUrl: IG_VIDEO, plays: IG_REEL.views }, null, contacts);
    for (const got of [search, listed, post]) {
      expect(got?.row).toMatchObject({ platform: "instagram", id: REEL_ID, author: "natgeo", url: `https://www.instagram.com/reel/${IG_REEL.shortcode}/`, views: IG_REEL.views, region: null, image: IG_COVER, caption: "Matcha at dawn, booking: [removed]" });
      expect(got?.videoUrl).toBe(IG_VIDEO);
    }
    expect(search?.row).toMatchObject({ shares: 12, foundBy: ["q"] });
    expect(contacts.snapshot()["instagram:natgeo"]?.[0]).toMatchObject({ kind: "email", source: "caption" });
    expect(contacts.snapshot().natgeo).toBeUndefined();
  });

  it("drops a reel with no valid shortcode or handle, keeps no media link off a media host, and leaves hidden counts unknown", () => {
    const contacts = new MemoryContactStore();
    expect(toInstagramReelRow({ ...reelBase, shortcode: "a/b", username: "natgeo" }, null, contacts)).toBeNull();
    expect(toInstagramReelRow({ ...reelBase, username: "nat..geo" }, null, contacts)).toBeNull();
    const odd = toInstagramReelRow({ ...reelBase, username: "natgeo", thumbnail: "https://example.com/a.jpg", videoUrl: "https://example.com/a.mp4", views: 5, countsHidden: true }, null, contacts);
    expect(odd).toMatchObject({ videoUrl: null, row: { image: null, views: null, likes: null } });
    expect(instagramListRows({ reels: [{ shortcode: "x" }, 3, null] })).toEqual([{ shortcode: "x" }]);
    expect(instagramListRows(null)).toEqual([]);
  });

  it("reads a profile, its bio's and link's contacts kept under its Instagram key", () => {
    const contacts = new MemoryContactStore();
    const raw = { handle: "natgeo", followers: 267114697, posts: null, verified: true, bio: "Stories. Email ann@example.com", externalUrl: "http://visitstore.bio/natgeo", avatarUrl: IG_AVATAR };
    const row = toInstagramCreatorRow(raw, "natgeo", contacts, [REEL_ID]);
    expect(row).toEqual({ platform: "instagram", handle: "natgeo", followers: 267114697, likes: null, videoCount: null, verified: true, bio: "Stories. Email [removed]", avatarUrl: IG_AVATAR, hasPublicEmail: true, sampledVideoIds: [REEL_ID] });
    expect(contacts.snapshot()["instagram:natgeo"]?.map((c) => c.source)).toEqual(["bio", "profile_link"]);
    expect(toInstagramCreatorRow({ ...raw, followers: 0 }, "natgeo", new MemoryContactStore(), [])?.followers).toBeNull();
    expect(toInstagramCreatorRow({ handle: "Gram" }, "", new MemoryContactStore(), [])?.handle).toBe("gram");
    expect(toInstagramCreatorRow({ handle: ".bad" }, "", new MemoryContactStore(), [])).toBeNull();
  });
});

describe("the same handle on TikTok and Instagram", () => {
  it("keeps two creators, two countries, two video lists and two contact records apart", () => {
    const contacts = new MemoryContactStore();
    const store = new MemoryEvidenceStore();
    const tt = toCreatorRow({ handle: "samehandle", followers: 10, bio: "tt mail tt@example.com" }, "samehandle", contacts, []);
    const ig = toInstagramCreatorRow({ handle: "samehandle", followers: 20, bio: "no mail here" }, "samehandle", contacts, []);
    if (!tt || !ig) throw new Error("rows");
    store.putCreator(tt);
    store.putCreator(ig);
    store.putCountry({ handle: "samehandle", country: "us" });
    store.putCountry({ platform: "instagram", handle: "samehandle", country: "GB" });
    const ttVideo = toVideoRow({ id: "123", author: "samehandle" }, null, contacts);
    const igVideo = toInstagramReelRow({ shortcode: IG_REEL.shortcode, username: "samehandle" }, null, contacts)?.row;
    if (!ttVideo || !igVideo) throw new Error("videos");
    store.putVideo(ttVideo);
    store.putVideo(igVideo);

    expect(store.getCreator("samehandle")?.followers).toBe(10);
    expect(store.getCreator("@SameHandle", "instagram")?.followers).toBe(20);
    expect(store.getCountry("samehandle")?.country).toBe("US");
    expect(store.getCountry("samehandle", "instagram")?.country).toBe("GB");
    expect(store.videosBy("samehandle").map((v) => v.id)).toEqual(["123"]);
    expect(store.videosBy("samehandle", "instagram").map((v) => v.id)).toEqual([REEL_ID]);
    expect([contacts.hasEmail("samehandle"), contacts.hasEmail("samehandle", "instagram")]).toEqual([true, false]);
    expect(Object.keys(contacts.snapshot()).sort()).toEqual(["samehandle"]);

    const reloaded = MemoryEvidenceStore.fromSnapshot(store.snapshot());
    expect(reloaded.getCreator("samehandle", "instagram")?.followers).toBe(20);
    expect(reloaded.getCountry("samehandle")?.country).toBe("US");
  });

  it("reads a run saved before Instagram, with no platform on any row, as TikTok's", () => {
    const video = toVideoRow({ id: "9", author: "ann" }, null, new MemoryContactStore());
    if (!video) throw new Error("video");
    expect(video).not.toHaveProperty("platform");
    const legacy: EvidenceSnapshot = {
      videos: [video],
      creators: [{ handle: "ann", followers: 5, likes: null, videoCount: null, verified: null, bio: "", avatarUrl: null, hasPublicEmail: false, sampledVideoIds: [] }],
      countries: [{ handle: "ann", country: "US" }],
      transcripts: [],
      watches: [],
    };
    const store = MemoryEvidenceStore.fromSnapshot(legacy);
    expect(store.getCreator("ann")?.followers).toBe(5);
    expect(store.getCreator("ann", "instagram")).toBeUndefined();
    expect(store.getCountry("ann")?.country).toBe("US");
    expect(store.videosBy("ann").map((v) => v.id)).toEqual(["9"]);
    expect(store.videosBy("ann", "instagram")).toEqual([]);
    expect(store.snapshot().creators[0]).not.toHaveProperty("platform");
  });
});

describe("a free run's Instagram allowance", () => {
  const PRICE = ENDPOINTS["instagram.profile"].priceUsd;
  const answering = (sent: string[]): FetchFn => async (input, init) => {
    sent.push(String(input).split("/v1/run/")[1] ?? "");
    const body = JSON.parse(String(init?.body)) as { source: string[] };
    return new Response(JSON.stringify({ costUsd: PRICE / 2, source: { id: body.source[0] }, output: { data: {} } }));
  };

  it("refuses an Instagram call past the allowance without counting it against the question", async () => {
    const budget = new Budget(1);
    const ig = new Allowance(PRICE * 1.5);
    const sent: string[] = [];
    const client = new AnyApiClient("k", budget, tablePrices(), answering(sent), { allowances: { instagram: ig } });
    expect(await client.run("instagram.profile", { handle: "a" })).toMatchObject({ ok: true });
    expect(ig.spentUsd).toBeCloseTo(PRICE / 2, 12);
    expect(budget.dataUsd).toBeCloseTo(PRICE / 2, 12);
    expect(await client.run("instagram.profile", { handle: "b" })).toMatchObject({ ok: true });
    const refused = await client.run("instagram.profile", { handle: "c" });
    expect(refused).toMatchObject({ ok: false, refused: true, platformRefused: "instagram" });
    expect([budget.refusedCalls, ig.refusedCalls, sent.length]).toEqual([0, 1, 2]);
    expect(await client.run("tiktok.profile", { handle: "c" })).toMatchObject({ ok: true });
    expect(client.allowanceLeft("instagram")).toBeCloseTo(PRICE / 2, 12);
    expect(client.allowanceLeft("tiktok")).toBeNull();
  });

  it("releases the allowance when the question's budget refuses the call, as an ordinary refusal", async () => {
    const budget = new Budget(PRICE / 2);
    const ig = new Allowance(FREE_IG_BUDGET_USD);
    const sent: string[] = [];
    const res = await new AnyApiClient("k", budget, tablePrices(), answering(sent), { allowances: { instagram: ig } }).run("instagram.profile", { handle: "a" });
    expect(res).toMatchObject({ ok: false, refused: true });
    expect(res.ok ? null : res.platformRefused).toBeUndefined();
    expect([ig.spentUsd, ig.refusedCalls, budget.refusedCalls, sent.length]).toEqual([0, 0, 1, 0]);
  });

  it("never lets calls started together pass the allowance, and settles each once on both", async () => {
    const budget = new Budget(1);
    const ig = new Allowance(PRICE * 3);
    const sent: string[] = [];
    const client = new AnyApiClient("k", budget, tablePrices(), answering(sent), { allowances: { instagram: ig } });
    const results = await Promise.all([1, 2, 3, 4, 5].map((n) => client.run("instagram.profile", { handle: `h${n}` })));
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    expect(sent).toHaveLength(3);
    expect(ig.spentUsd).toBeCloseTo((PRICE / 2) * 3, 12);
    expect(budget.dataUsd).toBeCloseTo(ig.spentUsd, 12);
    expect([ig.refusedCalls, budget.refusedCalls]).toEqual([2, 0]);
  });

  it("refuses a network the question does not allow before reserving or sending anything", async () => {
    const budget = new Budget(1);
    const ig = new Allowance(FREE_IG_BUDGET_USD);
    const sent: string[] = [];
    const client = new AnyApiClient("k", budget, tablePrices(), answering(sent), { allowances: { instagram: ig }, allowedPlatforms: new Set(["tiktok"]) });
    const res = await client.run("instagram.reels_search", { query: "matcha" });
    expect(res).toMatchObject({ ok: false, refused: false, error: "instagram is not enabled for this question" });
    expect([sent.length, ig.spentUsd, budget.spentUsd, budget.refusedCalls]).toEqual([0, 0, 0, 0]);
    expect(await client.run("tiktok.profile", { handle: "a" })).toMatchObject({ ok: true });
  });
});
