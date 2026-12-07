import type { ContactStore } from "../contactStore.ts";
import type { Contact } from "../contacts.ts";
import type { Observation, VideoRow, WatchRow } from "../evidence.ts";
import { extractSlideUrls } from "../ingest.ts";
import { toInstagramReelRow } from "../ingestInstagram.ts";
import { cleanText, wrapData } from "../untrusted.ts";
import { downscaleVideo } from "../video/downscale.ts";
import { fetchVideoFile, type Fetched } from "../video/fetchVideo.ts";
import { MAX_WATCH_SECONDS } from "../video/limits.ts";
import { probeSeconds } from "../video/probe.ts";
import { watchVideo, type WatchOutput } from "../video/watch.ts";
import { fetchSlides, selectSlides, watchSlides, type Slides } from "../video/watchSlides.ts";
import type { Args } from "./args.ts";
import { callError, type ToolContext, type ToolResult } from "./context.ts";
import { resolveVideo } from "./resolveVideo.ts";

const NO_FILE = "no downloadable file (deleted, private or a photo post)";
const NO_SLIDES = "no slides (deleted or private)";

/** Downloads a video or a slideshow's slides, has a video model watch it, and stores what it saw apart from why it worked. */
export async function inspectVideo(ctx: ToolContext, args: Args): Promise<ToolResult> {
  const resolved = await resolveVideo(ctx, args);
  if (!resolved.ok) return callError(ctx, resolved.failure);
  const video = resolved.video;
  const cached = ctx.store.getWatch(video.id);
  if (cached) return watchForModel(cached, video);
  if (video.platform === "instagram") return inspectReel(ctx, video);
  if (video.kind === "photo") return inspectSlideshow(ctx, video);
  const download = await ctx.anyapi.run("tiktok.video_download", { url: video.url });
  if (!download.ok) return callError(ctx, download, { video: video.id });
  const fileUrl = download.data?.sdVideoUrl ?? download.data?.videoUrl;
  if (typeof fileUrl !== "string") return { video: video.id, error: NO_FILE };
  const stated = numberOrNull(download.data?.durationSeconds) ?? video.durationSeconds;
  if (stated !== null && stated > MAX_WATCH_SECONDS) return tooLong(video);
  return ctx.videoSlot(async () => watchFile(ctx, video, await fetchVideoFile(fileUrl), numberOrNull(download.data?.durationSeconds)));
}

/**
 * A reel is watched from the file link a search, a creator's reels or the reel itself gave this run, with no
 * other call; when there is none or it no longer answers (they expire), `instagram.post` gives a fresh one.
 */
async function inspectReel(ctx: ToolContext, video: VideoRow): Promise<ToolResult> {
  if (video.durationSeconds !== null && video.durationSeconds > MAX_WATCH_SECONDS) return tooLong(video);
  return ctx.videoSlot(async () => {
    const known = ctx.videoUrls.get(video.id);
    const first = known ? await fetchVideoFile(known) : null;
    if (first && (first.ok || first.tooLarge)) return watchFile(ctx, video, first, video.durationSeconds);
    const post = await ctx.anyapi.run("instagram.post", { url: video.url });
    if (!post.ok) return callError(ctx, post, { video: video.id });
    const reel = post.data ? toInstagramReelRow(post.data, null, ctx.contacts) : null;
    if (!reel?.videoUrl) return { video: video.id, error: NO_FILE };
    ctx.videoUrls.set(video.id, reel.videoUrl);
    return watchFile(ctx, video, await fetchVideoFile(reel.videoUrl), reel.row.durationSeconds ?? video.durationSeconds);
  });
}

/**
 * A photo slideshow is read from the slide links a photo search or the post itself gave this run; when there are
 * none or none of them answers (they expire), `tiktok.photos` gives fresh ones, once.
 */
async function inspectSlideshow(ctx: ToolContext, video: VideoRow): Promise<ToolResult> {
  return ctx.videoSlot(async () => {
    const known = ctx.slideUrls.get(video.id) ?? [];
    let slides: Slides | null = known.length ? await fetchSlides(selectSlides(known)) : null;
    if (!slides?.ok) {
      const post = await ctx.anyapi.run("tiktok.photos", { url: video.url });
      if (!post.ok) return callError(ctx, post, { video: video.id });
      const fresh = extractSlideUrls(post.data);
      if (fresh.length === 0) return { video: video.id, error: NO_SLIDES };
      ctx.slideUrls.set(video.id, fresh);
      slides = await fetchSlides(selectSlides(fresh));
      if (!slides.ok) return { video: video.id, error: slides.error };
    }
    const watched = await watchSlides({ llm: ctx.llm, budget: ctx.spend, prices: ctx.modelPrices, images: slides.images, models: ctx.videoModels });
    if ("error" in watched) return { video: video.id, error: `video models failed: ${watched.error}` };
    const row = cleanWatch(video, watched, ctx.contacts);
    ctx.store.putWatch(row);
    return watchForModel(row, video);
  });
}

/** Has a downloaded file watched; the file's bytes, and every copy made of them, are released when this returns. */
async function watchFile(ctx: ToolContext, video: VideoRow, file: Fetched, statedSeconds: number | null): Promise<ToolResult> {
  if (!file.ok && file.tooLarge) return tooLong(video);
  if (!file.ok) return { video: video.id, error: file.error };
  const seconds = (await probeSeconds(file.bytes)) ?? statedSeconds;
  if (seconds === null) return { video: video.id, error: "the video's length is unknown, so its cost cannot be bounded" };
  if (seconds > MAX_WATCH_SECONDS) return tooLong(video);
  const watched = await watchVideo({
    llm: ctx.llm,
    budget: ctx.spend,
    prices: ctx.modelPrices,
    downscale: () => downscaleVideo(file.bytes),
    seconds,
    models: ctx.videoModels,
  });
  if ("error" in watched) return { video: video.id, error: `video models failed: ${watched.error}`, instead: "read_transcript gives what is said in it" };
  const row = cleanWatch(video, watched, ctx.contacts);
  ctx.store.putWatch(row);
  return watchForModel(row, video);
}

/** A video longer than the watcher was measured on, or too large to downscale (round 4, D4): its transcript is offered instead. */
function tooLong(video: VideoRow): ToolResult {
  return { video: video.id, error: "too long to watch", too_long: true, instead: "read_transcript gives what is said in it" };
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

/** What the video model wrote, cleaned like TikTok text before it is stored, shown or passed to the agent. */
export function cleanWatch(video: VideoRow, watched: WatchOutput, contacts: ContactStore): WatchRow {
  const sink = (found: Contact[]): void => contacts.add(video.author, found, "video", video.platform);
  const clean = (o: Observation): Observation => ({ at: cleanText(o.at, Infinity, sink), what: cleanText(o.what, Infinity, sink) });
  return {
    videoId: video.id,
    model: watched.model,
    fallbackReason: watched.fallbackReason === null ? null : cleanText(watched.fallbackReason, Infinity, sink),
    observations: watched.observations.map(clean),
    onScreenText: watched.onScreenText.map(clean),
    lookedAt: cleanText(watched.lookedAt, Infinity, sink),
    hypothesis: cleanText(watched.hypothesis, Infinity, sink),
  };
}

export function watchForModel(row: WatchRow, video: VideoRow): ToolResult {
  const show = (o: Observation): Observation => ({ at: o.at, what: wrapData(o.what) });
  return {
    evidence_id: `w:${row.videoId}`,
    video: row.videoId,
    creator: `@${video.author}`,
    ...(video.kind === "photo" ? { format: "photo_slideshow" } : {}),
    watched_by: row.model,
    second_watcher: row.fallbackReason !== null,
    what_was_looked_at: wrapData(row.lookedAt),
    observations: row.observations.map(show),
    on_screen_text: row.onScreenText.map(show),
    hypothesis_not_evidence: wrapData(row.hypothesis),
  };
}
