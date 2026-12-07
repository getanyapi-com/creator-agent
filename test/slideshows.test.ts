import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { runAgent } from "../src/agent.ts";
import { Budget } from "../src/budget.ts";
import { toDisplay } from "../src/display/build.ts";
import { answerVideo } from "../src/finish/render.ts";
import type { ChatModel, ChatRequest, Completion } from "../src/llm.ts";
import { MODEL_MAX_TOKENS } from "../src/limits.ts";
import { slideBoundUsd, SLIDE_TOKENS_PER_IMAGE } from "../src/modelCost.ts";
import type { Platform } from "../src/platform.ts";
import { tablePrices } from "../src/prices.ts";
import { openSession } from "../src/session.ts";
import { runResearchTool } from "../src/tools/dispatch.ts";
import { fetchSlides, normalizeSlide, selectSlides, SLIDE_WATCH_PROMPT, SLIDES_MAX_BYTES, watchSlides } from "../src/video/watchSlides.ts";
import { DAY, fakeAnyApi, NOW_SEC, ScriptedModel, searchRow, services, toolCall, verifierSaying } from "./fakes.ts";

const exec = promisify(execFile);
type Api = ReturnType<typeof fakeAnyApi>;
const endpoints = (api: Api) => api.requests.map((r) => r.endpoint);
/** What a request asked for, without the source pin the client adds. */
const asked = (r: Api["requests"][number] | undefined): Record<string, unknown> | undefined => {
  return r && Object.fromEntries(Object.entries(r.body).filter(([k]) => k !== "source" && k !== "allowFallbacks"));
};

function session(api: Api, platforms: Platform[], llm: ChatModel = new ScriptedModel([])) {
  const s = openSession("q", { kind: "free" }, services(api.make, llm));
  s.ctx.allowedPlatforms = new Set(platforms);
  return s;
}
const run = (s: ReturnType<typeof session>, name: string, args: Record<string, unknown>) => runResearchTool(s.ctx, name, JSON.stringify(args));

const SLIDE = (n: number): string => `https://p16-sign-va.tiktokcdn.com/tos-maliva-i-photomode-us/${n}~tplv-photomode-image.jpeg?x-signature=s${n}`;
const PHOTO_ID = "7580000000000000001";
const PHOTO_URL = `https://www.tiktok.com/@mealprepmia/photo/${PHOTO_ID}`;
const photoPost = (images: number[]) => ({ id: PHOTO_ID, author: "mealprepmia", title: "apps that plan my week", caption: "#mealprep", createdUtc: NOW_SEC - DAY, views: 41200, images: images.map((n) => ({ image: SLIDE(n) })) });
const HTML = new TextEncoder().encode("<!doctype html><html><body>Access denied</body></html>");

/** The width a JPEG states in its first frame header. */
function jpegWidth(bytes: Uint8Array): number {
  for (let i = 2; i < bytes.length - 8; i += 1) if (bytes[i] === 0xff && (bytes[i + 1] === 0xc0 || bytes[i + 1] === 0xc2)) return ((bytes[i + 7] ?? 0) << 8) | (bytes[i + 8] ?? 0);
  return -1;
}

/** A watcher that answers every slideshow, recording each request. */
class SlideModel implements ChatModel {
  readonly requests: ChatRequest[] = [];
  readonly promptTokens: number;
  constructor(promptTokens = 2500) {
    this.promptTokens = promptTokens;
  }
  async complete(_model: string, request: ChatRequest): Promise<Completion> {
    this.requests.push(request);
    return { content: JSON.stringify({ observations: [{ at: "slide 1", what: "a meal plan grid" }], on_screen_text: [{ at: "slide 1", what: "Recime" }], looked_at: "the slides", hypothesis: "a guess" }), toolCalls: [], costUsd: 0.000001, finishReason: "stop", promptTokens: this.promptTokens };
  }
}

describe("TikTok photo slideshows", () => {
  let png: Uint8Array;
  const realFetch = globalThis.fetch;
  beforeAll(async () => {
    const { stdout } = await exec("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "color=c=red:s=1080x1440", "-frames:v", "1", "-f", "image2", "-vcodec", "png", "pipe:1"], { encoding: "buffer" });
    png = new Uint8Array(stdout);
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
  });
  /** Serves each slide link as `serve` says: an image, an HTTP status, or HTML. */
  const serveSlides = (serve: (url: string) => number | "html" | "image"): string[] => {
    const fetched: string[] = [];
    globalThis.fetch = async (input) => {
      const url = String(input);
      fetched.push(url);
      const how = serve(url);
      if (how === "html") return new Response(HTML, { status: 200 });
      return how === "image" ? new Response(png, { status: 200 }) : new Response(null, { status: how });
    };
    return fetched;
  };

  it("chooses the first five slides and the last, and turns a slide into a JPEG at most 720 px wide, never an HTML page", async () => {
    expect(selectSlides([1, 2, 3, 4, 5, 6, 7, 8].map(SLIDE))).toEqual([1, 2, 3, 4, 5, 8].map((index) => ({ index, url: SLIDE(index) })));
    expect(selectSlides([SLIDE(1)])).toEqual([{ index: 1, url: SLIDE(1) }]);
    const jpeg = await normalizeSlide(png);
    expect(jpeg?.[0]).toBe(0xff);
    expect(jpegWidth(jpeg ?? new Uint8Array())).toBe(720);
    expect(await normalizeSlide(HTML)).toBeNull();
  });

  it("lists slideshows from search_photos and reads their slides with no other call, skipping a slide that is not an image", async () => {
    const api = fakeAnyApi({ "tiktok.search_photos": () => ({ posts: [photoPost([1, 2])], nextCursor: null }) });
    const llm = new SlideModel();
    const s = session(api, ["tiktok"], llm);
    expect(await run(s, "search_photos", { query: "meal plan app" })).toMatchObject({ platform: "tiktok", new_videos: 1, more_pages: false, videos: [{ id: PHOTO_ID, format: "photo_slideshow", slide_count: 2 }] });
    expect(await run(s, "search_photos", { query: "Meal Plan App" })).toMatchObject({ error: "no more pages for this search" });
    serveSlides((url) => (url === SLIDE(2) ? "html" : "image"));
    const result = await run(s, "inspect_video", { video: PHOTO_ID });
    expect(result).toMatchObject({ evidence_id: `w:${PHOTO_ID}`, creator: "@mealprepmia", format: "photo_slideshow", watched_by: "fake-video" });
    expect(endpoints(api)).toEqual(["tiktok.search_photos"]);
    const parts = llm.requests[0]?.messages[0]?.content as { type: string; text?: string; image_url?: { url: string } }[];
    expect(parts.map((p) => p.type)).toEqual(["text", "text", "image_url"]);
    expect(parts[0]?.text).toBe(SLIDE_WATCH_PROMPT);
    expect(parts[1]?.text).toBe("Slide 1:");
    expect(parts[2]?.image_url?.url).toMatch(/^data:image\/jpeg;base64,/);
    expect(await run(s, "read_transcript", { video: PHOTO_ID })).toEqual({ video: PHOTO_ID, error: "photo slideshows have no spoken captions; use inspect_video to read the slides" });
    expect(endpoints(api)).toEqual(["tiktok.search_photos"]);
  });

  it.each([403, 410])("asks tiktok.photos for fresh slide links once when the listed ones answer %i", async (status) => {
    const api = fakeAnyApi({ "tiktok.search_photos": () => ({ posts: [photoPost([1, 2])] }), "tiktok.photos": () => ({ id: PHOTO_ID, images: [{ image: SLIDE(11) }] }) });
    const s = session(api, ["tiktok"], new SlideModel());
    await run(s, "search_photos", { query: "meal plan app" });
    const fetched = serveSlides((url) => (url === SLIDE(11) ? "image" : status));
    expect(await run(s, "inspect_video", { video: PHOTO_ID })).toMatchObject({ evidence_id: `w:${PHOTO_ID}` });
    expect(fetched).toEqual([SLIDE(1), SLIDE(2), SLIDE(11)]);
    expect(api.requests.filter((r) => r.endpoint === "tiktok.photos").map(asked)).toEqual([{ url: PHOTO_URL }]);
  });

  it("asks tiktok.photos when a listed slideshow came with no slide links", async () => {
    const api = fakeAnyApi({ "tiktok.search_photos": () => ({ posts: [photoPost([])] }), "tiktok.photos": () => ({ id: PHOTO_ID, images: [{ image: SLIDE(3) }] }) });
    const s = session(api, ["tiktok"], new SlideModel());
    await run(s, "search_photos", { query: "meal plan app" });
    serveSlides(() => "image");
    expect(await run(s, "inspect_video", { video: PHOTO_ID })).toMatchObject({ evidence_id: `w:${PHOTO_ID}` });
    expect(endpoints(api)).toEqual(["tiktok.search_photos", "tiktok.photos"]);
  });

  it("reads a pasted photo link with tiktok.photos alone, when tiktok.video is not published", async () => {
    const api = fakeAnyApi({ "tiktok.photos": () => ({ ...photoPost([4]), author: undefined, authorHandle: "MealPrepMia" }) }, undefined, { ...tablePrices(), "tiktok.video": null });
    const s = session(api, ["tiktok"], new SlideModel());
    serveSlides(() => "image");
    expect(await run(s, "inspect_video", { video: PHOTO_URL })).toMatchObject({ evidence_id: `w:${PHOTO_ID}`, format: "photo_slideshow" });
    expect(endpoints(api)).toEqual(["tiktok.photos"]);
    expect(s.ctx.store.getVideo(PHOTO_ID)).toMatchObject({ kind: "photo", url: PHOTO_URL, author: "mealprepmia", views: 41200 });
    expect(await run(s, "read_transcript", { video: PHOTO_URL })).toMatchObject({ error: expect.stringMatching(/^photo slideshows have no spoken captions/) });
  });

  it("holds each watcher's call at the measured tokens a slide, its slide labels counted, and refuses a reply that saw no slides", async () => {
    const prices = { g: { promptUsd: 1.5e-7, completionUsd: 4.7e-7 }, m: { promptUsd: 1.2e-7, completionUsd: 4.75e-7 } };
    const text = `${SLIDE_WATCH_PROMPT}Slide 1:Slide 2:Slide 3:`;
    const bound = slideBoundUsd(prices, "g", text, 3, MODEL_MAX_TOKENS);
    expect(bound).toBeCloseTo(0.4 * ((Buffer.byteLength(text) + SLIDE_TOKENS_PER_IMAGE * 3) * 1.5e-7 + MODEL_MAX_TOKENS * 4.7e-7), 12);
    const images = [1, 2, 3].map((index) => ({ index, bytes: new Uint8Array(3) }));
    const models = { primary: "g", fallback: "m" };
    expect(await watchSlides({ llm: new SlideModel(), budget: new Budget(bound), prices, images, models })).toMatchObject({ model: "g", fallbackReason: null });
    expect(await watchSlides({ llm: new SlideModel(), budget: new Budget(bound * 0.99), prices, images, models })).toMatchObject({ model: "m", fallbackReason: expect.stringContaining("g: the budget has no room") });
    const museBound = slideBoundUsd(prices, "m", text, 3, MODEL_MAX_TOKENS);
    expect(await watchSlides({ llm: new SlideModel(), budget: new Budget(museBound * 0.99), prices, images, models })).toEqual({ error: expect.stringMatching(/g: the budget has no room.*m: the budget has no room/) });
    expect(await watchSlides({ llm: new SlideModel(100), budget: new Budget(1), prices, images, models })).toMatchObject({ error: expect.stringContaining("g: did not receive the slides") });
  });

  it("labels each slide with its number in the slideshow, past a skipped slide and the gap before the last", async () => {
    const urls = [1, 2, 3, 4, 5, 6, 7, 8].map(SLIDE);
    const chosen = selectSlides(urls);
    expect(chosen.map((s) => s.index)).toEqual([1, 2, 3, 4, 5, 8]);
    const slides = await fetchSlides(chosen, async (url) => new Response(String(url) === SLIDE(2) ? HTML : png, { status: 200 }));
    if (!slides.ok) throw new Error(slides.error);
    expect(slides.images.map((i) => i.index)).toEqual([1, 3, 4, 5, 8]);
    const llm = new SlideModel();
    await watchSlides({ llm, budget: new Budget(1), prices: { g: { promptUsd: 1.5e-7, completionUsd: 4.7e-7 }, m: { promptUsd: 1.5e-7, completionUsd: 4.7e-7 } }, images: slides.images, models: { primary: "g", fallback: "m" } });
    const parts = llm.requests[0]?.messages[0]?.content as { type: string; text?: string }[];
    expect(parts.slice(1).filter((p) => p.type === "text").map((p) => p.text)).toEqual(["Slide 1:", "Slide 3:", "Slide 4:", "Slide 5:", "Slide 8:"]);
    expect(parts.slice(1).map((p) => p.type)).toEqual(Array.from({ length: 5 }, () => ["text", "image_url"]).flat());
  });

  it("counts bytes a failed slide read toward the slideshow's limit, and starts no fetch past it", async () => {
    const CHUNK = 1_000_000;
    const chunk = new Uint8Array(CHUNK);
    let read = 0;
    let fetches = 0;
    /** A slide host that streams endlessly with no stated length. */
    const endless = async () => {
      fetches += 1;
      const body = new ReadableStream<Uint8Array>({ pull: (c) => void ((read += CHUNK), c.enqueue(chunk)) }, { highWaterMark: 0 });
      return new Response(body, { status: 200 });
    };
    expect(await fetchSlides(selectSlides([1, 2, 3, 4, 5, 6].map(SLIDE)), endless)).toMatchObject({ ok: false });
    expect(fetches).toBe(3);
    expect(read).toBeLessThanOrEqual(SLIDES_MAX_BYTES + CHUNK);
  });

  it("makes a post first seen as a video a slideshow when its photo link is pasted, and reads its slides", async () => {
    const api = fakeAnyApi({ "tiktok.search_keyword": () => ({ videos: [searchRow(PHOTO_ID, "mealprepmia", 41200)] }), "tiktok.photos": () => photoPost([1, 2]) });
    const llm = new SlideModel();
    const s = session(api, ["tiktok"], llm);
    await run(s, "search_videos", { query: "meal plan app" });
    expect(s.ctx.store.getVideo(PHOTO_ID)?.kind).not.toBe("photo");
    serveSlides(() => "image");
    expect(await run(s, "inspect_video", { video: PHOTO_URL })).toMatchObject({ evidence_id: `w:${PHOTO_ID}`, format: "photo_slideshow" });
    expect(endpoints(api)).toEqual(["tiktok.search_keyword", "tiktok.photos"]);
    expect(llm.requests).toHaveLength(1);
    expect(s.ctx.store.getVideo(PHOTO_ID)).toMatchObject({ kind: "photo", url: PHOTO_URL });
  });

  it("carries the slideshow kind into the answer and the display object", async () => {
    const api = fakeAnyApi({ "tiktok.search_photos": () => ({ posts: [photoPost([1])] }), "tiktok.profile": (body) => ({ handle: body.handle, followers: 900, bio: "meal prep" }) });
    const script = [
      () => [toolCall("p", "search_photos", { query: "meal plan app" })],
      () => [toolCall("f", "finish", { answer: "@mealprepmia posts app slideshows.", creators: [{ handle: "mealprepmia", proof_video_id: PHOTO_ID, criteria: [] }] })],
    ];
    const out = await runAgent("Find meal plan app creators", { kind: "free" }, services(api.make, new ScriptedModel(script, 0.0002, verifierSaying("supported"))));
    expect(out.answer.creators[0]?.proofVideo).toMatchObject({ kind: "photo", url: PHOTO_URL });
    const display = toDisplay(out);
    expect(display.creators[0]?.proofVideo).toMatchObject({ kind: "photo", url: PHOTO_URL });
    expect(display.steps.map((s) => s.label)).toContain('Searched TikTok slideshows for "meal plan app"');
    const stored = out.evidence.videos.find((v) => v.id === PHOTO_ID);
    expect(stored && answerVideo({ ...stored, kind: undefined }, NOW_SEC, null)).not.toHaveProperty("kind");
  });
});
