import type { RunResult } from "../anyapi.ts";
import type { VideoRow } from "../evidence.ts";
import { hashtagListRows, toHashtagVideoRow } from "../ingest.ts";
import { instagramHashtagRows, toInstagramHashtagRow } from "../ingestInstagram.ts";
import type { Platform } from "../platform.ts";
import { hashtagArg, platformArg, type Args } from "./args.ts";
import { callError, type ToolContext, type ToolResult } from "./context.ts";
import { keptReel, nextCursor, showRows } from "./searchRows.ts";

type Found = Extract<RunResult, { ok: true }>;

/** One page's posts as evidence: TikTok's videos, or Instagram's reels only, each reel's file link kept for this run. */
function pageRows(ctx: ToolContext, platform: Platform, res: Found, hashtag: string): VideoRow[] {
  if (platform === "tiktok") return hashtagListRows(res.data).flatMap((raw) => toHashtagVideoRow(raw, hashtag, ctx.contacts) ?? []);
  return instagramHashtagRows(res.data).flatMap((raw) => keptReel(ctx, toInstagramHashtagRow(raw, hashtag, ctx.contacts)) ?? []);
}

/**
 * One page of the posts under a hashtag: `tiktok.hashtag_videos`, or `instagram.hashtag_top_posts`, where only
 * reels are kept. Asking for the same hashtag on the same network again fetches its next page; rows are left out
 * and shown as a video search's are.
 */
export async function searchHashtag(ctx: ToolContext, args: Args): Promise<ToolResult> {
  const platform = platformArg(args, ctx.allowedPlatforms);
  const hashtag = hashtagArg(args);
  const key = `${platform}|${hashtag}`;
  const cursor = ctx.hashtagCursors.get(key);
  if (cursor === null) return { platform, hashtag: `#${hashtag}`, error: "no more pages for this hashtag" };
  const input: Args = cursor ? { hashtag, cursor } : { hashtag };
  const res = await ctx.anyapi.run(platform === "tiktok" ? "tiktok.hashtag_videos" : "instagram.hashtag_top_posts", input);
  if (!res.ok) return callError(ctx, res, { platform, hashtag: `#${hashtag}` });
  ctx.hashtagCursors.set(key, nextCursor(res.data));
  return { platform, hashtag: `#${hashtag}`, ...showRows(ctx, pageRows(ctx, platform, res, hashtag), args), more_pages: ctx.hashtagCursors.get(key) !== null };
}
