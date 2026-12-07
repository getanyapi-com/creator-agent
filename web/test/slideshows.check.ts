import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, expect, test } from "vitest";
import { WatchPlayer } from "@/components/watch/WatchPlayer";
import { toThread } from "@/data/adapter";
import type { DisplayRun } from "@/server/live/displayTypes";
import { browserImage, isHeic, readMedia, saveMedia } from "@/server/live/media";
import { SLIDE_MAX_BYTES } from "../../src/video/watchSlides.ts";
import { seedRun } from "./seed";

const exec = promisify(execFile);
const host = "https://p16-sign.tiktokcdn-us.com";
const row = (id: string, url: string, kind?: "photo" | "video") => ({ id, url, kind, creator: "mealprepmia", views: 4200, likes: 1, postedUtc: 1, daysAgo: 3, region: "US", paidLabel: false, caption: "a hook", note: [], imageUrl: `${host}/${id}.jpeg` });
const display = (videos: ReturnType<typeof row>[]) => ({
  question: "What slideshows sell meal plan apps?",
  sections: [],
  creators: [],
  videos,
  patterns: [{ text: "Plan hooks", videoIds: [...videos.map((v) => v.id), "999"] }],
  answer: [],
  assumptions: [],
  limitsSentences: [],
  notFound: [],
  steps: [],
  cost: { limitUsd: 0.1, totalUsd: 0, dataCalls: 0, modelTurns: 0, wallMs: 0 },
});
const thread = (d: ReturnType<typeof display>) => toThread({ id: "t", askedAt: null, tier: "free", walletStop: null, display: d as unknown as DisplayRun, media: () => undefined });

test("a slideshow keeps its kind in the view, one saved before kinds is told by its link, and any other post is a video", () => {
  const t = thread(
    display([
      row("101", "https://www.tiktok.com/@mealprepmia/photo/101", "photo"),
      row("102", "https://www.tiktok.com/@mealprepmia/photo/102"),
      row("103", "https://www.tiktok.com/@mealprepmia/video/103"),
      row("104", "https://www.tiktok.com/@mealprepmia/video/104", "video"),
    ]),
  );
  expect(t.patterns[0]?.videos.map((v) => [v.id, v.kind])).toEqual([
    ["101", "photo"],
    ["102", "photo"],
    ["103", "video"],
    ["104", "video"],
    ["999", "video"],
  ]);
});

test("a slideshow shows its cover and a link to TikTok in the player's box, never TikTok's video player", () => {
  const [video] = thread(display([row("101", "https://www.tiktok.com/@mealprepmia/photo/101", "photo")])).patterns[0]!.videos;
  const html = renderToStaticMarkup(createElement(WatchPlayer, { video: { ...video!, thumbnailUrl: "/m/video-101" }, title: "@mealprepmia's slideshow", width: 270, height: 480, onSilent: () => undefined }));
  expect(html).toContain('data-kind="photo"');
  expect(html).toContain('src="/m/video-101"');
  expect(html).toContain('href="https://www.tiktok.com/@mealprepmia/photo/101"');
  expect(html).toContain("View slideshow on TikTok");
  expect(html).not.toContain("<iframe");
});

/** A PNG, and the same picture in a HEIF container under a HEIC brand, as TikTok's photo hosts serve slides behind a .jpeg name. */
let png: Buffer;
let heic: Buffer;
beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), "slideshow-check-"));
  try {
    const color = ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=red:s=64x64", "-frames:v", "1"];
    await exec("ffmpeg", [...color, join(dir, "a.png")]);
    await exec("ffmpeg", [...color, "-c:v", "libaom-av1", "-still-picture", "1", join(dir, "a.avif")]);
    png = await readFile(join(dir, "a.png"));
    heic = await readFile(join(dir, "a.avif"));
    heic.write("heic", 8, "ascii");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

const HTML = Buffer.from("<!doctype html><title>Access denied</title>");
const isJpeg = (bytes: Buffer | undefined) => bytes?.[0] === 0xff && bytes[1] === 0xd8;

test("a HEIC cover is saved as a JPEG whatever type it came under, a browser image is kept as it is, and anything else is dropped", async () => {
  expect([isHeic(heic), isHeic(png), isHeic(HTML)]).toEqual([true, false, false]);
  for (const type of ["image/jpeg", "image/heic", "image/heif", "application/octet-stream"]) {
    const image = await browserImage(type, heic);
    expect(image).toMatchObject({ type: "image/jpeg", ext: "jpg" });
    expect(isJpeg(image?.bytes)).toBe(true);
  }
  expect(await browserImage("image/png", png)).toEqual({ type: "image/png", ext: "png", bytes: png });
  expect(await browserImage("application/octet-stream", HTML)).toBeNull();
  expect(await browserImage("text/html", HTML)).toBeNull();
  expect(await browserImage("image/png", Buffer.alloc(SLIDE_MAX_BYTES + 1))).toBeNull();
});

test("a slideshow cover TikTok serves as image/jpeg with HEIC bytes is saved as a JPEG a browser shows", async () => {
  const d = display([row("101", "https://www.tiktok.com/@mealprepmia/photo/101", "photo")]);
  const id = "5b5b5b5b5b5b";
  await seedRun({ id, status: "done", display: d });
  globalThis.fetch = async () => new Response(new Uint8Array(heic), { headers: { "content-type": "image/jpeg" } });
  await saveMedia(id, d as unknown as DisplayRun);
  const saved = await readMedia(id, "video-101.jpg", null);
  expect(saved?.type).toBe("image/jpeg");
  expect(isJpeg(saved?.bytes)).toBe(true);
});
