import type { RunResult } from "../anyapi.ts";
import type { VideoRow } from "../evidence.ts";
import { listRows, toVideoRow } from "../ingest.ts";
import { instagramListRows, toInstagramReelRow } from "../ingestInstagram.ts";
import { daysAgo } from "../metrics.ts";
import type { Platform } from "../platform.ts";
import { cleanText, wrapData } from "../untrusted.ts";
import { daysArg, platformArg, queryArg, sortArg, type Args } from "./args.ts";
import { callError, type ToolContext, type ToolResult } from "./context.ts";
import { rowMiss, toolChecks, type RowMiss } from "./toolChecks.ts";
import type { TraceTurn } from "../trace.ts";

/** Caption length shown to the model (spec: "cleaned caption (120 chars)"). */
export const CAPTION_CHARS = 120;
/** Rows shown per search, as in the loop proof (`loop.py`, 14), highest views first. */
const ROWS_SHOWN = 14;

export function videoForModel(v: VideoRow, nowSec: number): ToolResult {
  return {
    id: v.id,
    platform: v.platform ?? "tiktok",
    creator: `@${v.author}`,
    views: v.views,
    country_of_video: v.region,
    days_ago: daysAgo(v.createdUtc, nowSec),
    paid_label: v.paidLabel,
    caption: wrapData(cleanText(v.caption, CAPTION_CHARS, () => undefined)),
    found_by: v.foundBy,
  };
}

type LeftOut = Record<RowMiss, number>;

/** Whether a video search in this run left out a row for its region, which can hide a creator based in the asked country. */
export function searchLeftOutByRegion(trace: TraceTurn[]): boolean {
  return trace.some((t) => t.toolCalls.some((c) => c.name === "search_videos" && Number((c.result.left_out_by_checks as Partial<LeftOut> | undefined)?.region) > 0));
}

/**
 * The rows to show: those that miss no check a search row settles (views, recency, region), highest
 * views first. Buying each creator's profile here as well (round 4, D2) was measured and not kept.
 */
function rowsInRange(ctx: ToolContext, fresh: VideoRow[], args: Args): { shown: VideoRow[]; leftOut: LeftOut; ignored: string[] } {
  const { checks, ignored } = toolChecks(ctx, args);
  const leftOut: LeftOut = { views: 0, recency: 0, region: 0 };
  const passing = fresh.filter((v) => {
    const miss = rowMiss(v, checks, ctx.nowSec);
    if (miss) leftOut[miss] += 1;
    return miss === null;
  });
  passing.sort((a, b) => (b.views ?? -1) - (a.views ?? -1));
  return { shown: passing.slice(0, ROWS_SHOWN), leftOut, ignored };
}

type Found = Extract<RunResult, { ok: true }>;

/** One page's rows as evidence: TikTok's, or Instagram's with each reel's file link kept for this run and, as its search has no date filter, the code's own. */
function pageRows(ctx: ToolContext, platform: Platform, res: Found, query: string, days: number): VideoRow[] {
  if (platform === "tiktok") return listRows(res.data).flatMap((raw) => toVideoRow(raw, query, ctx.contacts) ?? []);
  return instagramListRows(res.data).flatMap((raw) => {
    const reel = toInstagramReelRow(raw, query, ctx.contacts);
    if (!reel) return [];
    if (reel.videoUrl) ctx.videoUrls.set(reel.row.id, reel.videoUrl);
    const age = daysAgo(reel.row.createdUtc, ctx.nowSec);
    return days > 0 && age !== null && age > days ? [] : [reel.row];
  });
}

/**
 * One page of `tiktok.search_keyword` or `instagram.reels_search`; asking the same search on the same network
 * again fetches its next page. Rows that already miss a check of the question's (or one the model assumes) on
 * views, recency or region are left out and counted (round 4, D2 and F1).
 */
export async function searchVideos(ctx: ToolContext, args: Args): Promise<ToolResult> {
  const platform = platformArg(args, ctx.allowedPlatforms);
  const query = queryArg(args);
  const sort = sortArg(args);
  const days = daysArg(args);
  const key = `${platform}|${query.toLowerCase()}|${sort}|${days}`;
  const cursor = ctx.searchCursors.get(key);
  if (cursor === null) return { platform, query, error: "no more pages for this search" };
  const input: Args = platform === "tiktok" ? { query, sortBy: sort, datePosted: days } : { query };
  if (cursor) input.cursor = cursor;
  const res = await ctx.anyapi.run(platform === "tiktok" ? "tiktok.search_keyword" : "instagram.reels_search", input);
  if (!res.ok) return callError(ctx, res, { platform, query });
  const next = res.data?.nextCursor;
  ctx.searchCursors.set(key, typeof next === "string" && next ? next : null);
  const fresh: VideoRow[] = [];
  let seenBefore = 0;
  for (const row of pageRows(ctx, platform, res, query, days)) {
    const stored = ctx.store.putVideo(row);
    if (ctx.shownVideos.has(stored.id)) seenBefore += 1;
    else if (!fresh.some((v) => v.id === stored.id)) fresh.push(stored);
  }
  const { shown, leftOut, ignored } = rowsInRange(ctx, fresh, args);
  shown.forEach((v) => ctx.shownVideos.add(v.id));
  const leftOutTotal = Object.values(leftOut).reduce((a, b) => a + b, 0);
  return {
    platform,
    query,
    ...(platform === "tiktok" ? { sort } : {}),
    days,
    videos: shown.map((v) => videoForModel(v, ctx.nowSec)),
    new_videos: fresh.length,
    not_shown: fresh.length - leftOutTotal - shown.length,
    left_out_by_checks: leftOutTotal ? leftOut : undefined,
    checks_ignored: ignored.length ? ignored : undefined,
    already_seen: seenBefore,
    more_pages: ctx.searchCursors.get(key) !== null,
  };
}
