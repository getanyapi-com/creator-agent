import type { RunResult } from "../anyapi.ts";
import type { VideoRow } from "../evidence.ts";
import { listRows, toVideoRow } from "../ingest.ts";
import { instagramListRows, toInstagramReelRow } from "../ingestInstagram.ts";
import { daysAgo } from "../metrics.ts";
import type { Platform } from "../platform.ts";
import { daysArg, platformArg, queryArg, sortArg, type Args } from "./args.ts";
import { callError, type ToolContext, type ToolResult } from "./context.ts";
import { keptReel, nextCursor, showRows, type LeftOut } from "./searchRows.ts";
import type { TraceTurn } from "../trace.ts";

/** Whether a video search in this run left out a row for its region, which can hide a creator based in the asked country. */
export function searchLeftOutByRegion(trace: TraceTurn[]): boolean {
  return trace.some((t) => t.toolCalls.some((c) => c.name === "search_videos" && Number((c.result.left_out_by_checks as Partial<LeftOut> | undefined)?.region) > 0));
}

type Found = Extract<RunResult, { ok: true }>;

/** One page's rows as evidence: TikTok's, or Instagram's with each reel's file link kept for this run and, as its search has no date filter, the code's own. */
function pageRows(ctx: ToolContext, platform: Platform, res: Found, query: string, days: number): VideoRow[] {
  if (platform === "tiktok") return listRows(res.data).flatMap((raw) => toVideoRow(raw, query, ctx.contacts) ?? []);
  return instagramListRows(res.data).flatMap((raw) => {
    const row = keptReel(ctx, toInstagramReelRow(raw, query, ctx.contacts));
    if (!row) return [];
    const age = daysAgo(row.createdUtc, ctx.nowSec);
    return days > 0 && age !== null && age > days ? [] : [row];
  });
}

/**
 * One page of `tiktok.search_keyword` or `instagram.reels_search`; asking the same search on the same network
 * again fetches its next page. Instagram's search looks back any length of time unless asked: its results are
 * few and older reels still show what works (2026-12-06), while a recency limit the question states still applies.
 */
export async function searchVideos(ctx: ToolContext, args: Args): Promise<ToolResult> {
  const platform = platformArg(args, ctx.allowedPlatforms);
  const query = queryArg(args);
  const sort = sortArg(args);
  const days = daysArg(args, platform === "instagram" ? 0 : 30);
  const key = `${platform}|${query.toLowerCase()}|${sort}|${days}`;
  const cursor = ctx.searchCursors.get(key);
  if (cursor === null) return { platform, query, error: "no more pages for this search" };
  const input: Args = platform === "tiktok" ? { query, sortBy: sort, datePosted: days } : { query };
  if (cursor) input.cursor = cursor;
  const res = await ctx.anyapi.run(platform === "tiktok" ? "tiktok.search_keyword" : "instagram.reels_search", input);
  if (!res.ok) return callError(ctx, res, { platform, query });
  ctx.searchCursors.set(key, nextCursor(res.data));
  return {
    platform,
    query,
    ...(platform === "tiktok" ? { sort } : {}),
    days,
    ...showRows(ctx, pageRows(ctx, platform, res, query, days), args),
    more_pages: ctx.searchCursors.get(key) !== null,
  };
}
