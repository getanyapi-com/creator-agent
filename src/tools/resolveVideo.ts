import type { RunResult } from "../anyapi.ts";
import type { VideoRow } from "../evidence.ts";
import { toPhotoPostRow, toVideoRow } from "../ingest.ts";
import { toInstagramReelRow } from "../ingestInstagram.ts";
import { videoUrl } from "../platform.ts";
import { videoArg, type Args, type VideoRef } from "./args.ts";
import type { ToolContext } from "./context.ts";

export type Resolved = { ok: true; video: VideoRow } | { ok: false; failure: Extract<RunResult, { ok: false }> };

const NOT_FOUND: Resolved = { ok: false, failure: { ok: false, refused: false, error: "video not found" } };

/**
 * A pasted TikTok photo link not seen yet, read with `tiktok.photos`, which gives the slideshow's figures and its
 * slide links, kept for this run so watching it needs no other call.
 */
async function resolvePhoto(ctx: ToolContext, ref: VideoRef & { author: string }): Promise<Resolved> {
  const res = await ctx.anyapi.run("tiktok.photos", { url: videoUrl("tiktok", ref.author, ref.id, "photo") });
  if (!res.ok) return { ok: false, failure: res };
  const post = res.data ? toPhotoPostRow({ ...res.data, author: res.data.authorHandle ?? ref.author }, null, ctx.contacts) : null;
  if (!post || post.row.id !== ref.id) return NOT_FOUND;
  if (post.slideUrls.length) ctx.slideUrls.set(post.row.id, post.slideUrls);
  return { ok: true, video: ctx.store.putVideo(post.row) };
}

/**
 * Finds a post in evidence (a slideshow once named by its photo link), or fetches it when the model names one not
 * seen yet: `tiktok.photos` for a TikTok photo link, `tiktok.video` for any other TikTok post, or `instagram.post`
 * for a reel, whose file link is kept for this run. A post on a network the question does not research is refused before anything is fetched.
 */
export async function resolveVideo(ctx: ToolContext, args: Args): Promise<Resolved> {
  const ref = videoArg(args);
  if (!ctx.allowedPlatforms.has(ref.platform)) return { ok: false, failure: { ok: false, refused: false, error: `${ref.platform} is not part of this question` } };
  const known = ctx.store.getVideo(ref.id);
  // An explicit photo link makes a post seen as a video a slideshow; the store rebuilds its link from the kind.
  if (known) return { ok: true, video: ref.kind === "photo" && known.kind !== "photo" ? ctx.store.putVideo({ ...known, kind: "photo" }) : known };
  if (ref.platform === "instagram") {
    const res = await ctx.anyapi.run("instagram.post", { url: videoUrl("instagram", ref.author ?? "", ref.id) });
    if (!res.ok) return { ok: false, failure: res };
    const reel = res.data ? toInstagramReelRow(res.data, null, ctx.contacts) : null;
    if (!reel) return NOT_FOUND;
    if (reel.videoUrl) ctx.videoUrls.set(reel.row.id, reel.videoUrl);
    return { ok: true, video: ctx.store.putVideo(reel.row) };
  }
  if (ref.kind === "photo" && ref.author) return resolvePhoto(ctx, { ...ref, author: ref.author });
  const input = ref.author ? { url: videoUrl("tiktok", ref.author, ref.id) } : { id: ref.id };
  const res = await ctx.anyapi.run("tiktok.video", input);
  if (!res.ok) return { ok: false, failure: res };
  const row = res.data ? toVideoRow(res.data, null, ctx.contacts) : null;
  if (!row) return NOT_FOUND;
  return { ok: true, video: ctx.store.putVideo(row) };
}
