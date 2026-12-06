import type { RunResult } from "../anyapi.ts";
import type { VideoRow } from "../evidence.ts";
import { toVideoRow } from "../ingest.ts";
import { toInstagramReelRow } from "../ingestInstagram.ts";
import { videoUrl } from "../platform.ts";
import { videoArg, type Args } from "./args.ts";
import type { ToolContext } from "./context.ts";

export type Resolved = { ok: true; video: VideoRow } | { ok: false; failure: Extract<RunResult, { ok: false }> };

/**
 * Finds a video in evidence, or fetches it when the model names one not seen yet: `tiktok.video`, or
 * `instagram.post` for a reel, whose file link is kept for this run. A video on a network the question does not
 * research is refused before anything is fetched.
 */
export async function resolveVideo(ctx: ToolContext, args: Args): Promise<Resolved> {
  const ref = videoArg(args);
  if (!ctx.allowedPlatforms.has(ref.platform)) return { ok: false, failure: { ok: false, refused: false, error: `${ref.platform} is not part of this question` } };
  const known = ctx.store.getVideo(ref.id);
  if (known) return { ok: true, video: known };
  if (ref.platform === "instagram") {
    const res = await ctx.anyapi.run("instagram.post", { url: videoUrl("instagram", ref.author ?? "", ref.id) });
    if (!res.ok) return { ok: false, failure: res };
    const reel = res.data ? toInstagramReelRow(res.data, null, ctx.contacts) : null;
    if (!reel) return { ok: false, failure: { ok: false, refused: false, error: "video not found" } };
    if (reel.videoUrl) ctx.videoUrls.set(reel.row.id, reel.videoUrl);
    return { ok: true, video: ctx.store.putVideo(reel.row) };
  }
  const input = ref.author ? { url: videoUrl("tiktok", ref.author, ref.id) } : { id: ref.id };
  const res = await ctx.anyapi.run("tiktok.video", input);
  if (!res.ok) return { ok: false, failure: res };
  const row = res.data ? toVideoRow(res.data, null, ctx.contacts) : null;
  if (!row) return { ok: false, failure: { ok: false, refused: false, error: "video not found" } };
  return { ok: true, video: ctx.store.putVideo(row) };
}
