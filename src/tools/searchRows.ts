import type { VideoRow } from "../evidence.ts";
import type { Raw } from "../ingest.ts";
import { daysAgo } from "../metrics.ts";
import { cleanText, wrapData } from "../untrusted.ts";
import type { Args } from "./args.ts";
import type { ToolContext, ToolResult } from "./context.ts";
import { rowMiss, toolChecks, type RowMiss } from "./toolChecks.ts";

/** Caption length shown to the model (spec: "cleaned caption (120 chars)"). */
export const CAPTION_CHARS = 120;
/** Rows shown per search, as in the loop proof (`loop.py`, 14), highest views first. */
const ROWS_SHOWN = 14;

/** One listed post as the model sees it; a photo slideshow says so, with how many slides this run read for it. */
export function videoForModel(v: VideoRow, nowSec: number, slideCount?: number): ToolResult {
  return {
    id: v.id,
    platform: v.platform ?? "tiktok",
    creator: `@${v.author}`,
    ...(v.kind === "photo" ? { format: "photo_slideshow", slide_count: slideCount ?? null } : {}),
    views: v.views,
    country_of_video: v.region,
    days_ago: daysAgo(v.createdUtc, nowSec),
    paid_label: v.paidLabel,
    caption: wrapData(cleanText(v.caption, CAPTION_CHARS, () => undefined)),
    found_by: v.foundBy,
  };
}

export type LeftOut = Record<RowMiss, number>;

/** A listing's next-page cursor, or null when it has no more pages. */
export function nextCursor(data: Raw | null): string | null {
  const next = data?.nextCursor;
  return typeof next === "string" && next ? next : null;
}

/** An Instagram reel read from a listing, with its file link kept for this run so watching it needs no other call. */
export function keptReel(ctx: ToolContext, reel: { row: VideoRow; videoUrl: string | null } | null): VideoRow | null {
  if (!reel) return null;
  if (reel.videoUrl) ctx.videoUrls.set(reel.row.id, reel.videoUrl);
  return reel.row;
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

/**
 * One page of a listing into evidence and the model's view: every row stored, only rows not shown before
 * counted as new, rows that already miss a check of the question's (or one the model assumes) on views, recency or
 * region left out and counted (round 4, D2 and F1), and the rest shown highest views first.
 */
export function showRows(ctx: ToolContext, rows: VideoRow[], args: Args): ToolResult {
  const fresh: VideoRow[] = [];
  let seenBefore = 0;
  for (const row of rows) {
    const stored = ctx.store.putVideo(row);
    if (ctx.shownVideos.has(stored.id)) seenBefore += 1;
    else if (!fresh.some((v) => v.id === stored.id)) fresh.push(stored);
  }
  const { shown, leftOut, ignored } = rowsInRange(ctx, fresh, args);
  shown.forEach((v) => ctx.shownVideos.add(v.id));
  const leftOutTotal = Object.values(leftOut).reduce((a, b) => a + b, 0);
  return {
    videos: shown.map((v) => videoForModel(v, ctx.nowSec, ctx.slideUrls.get(v.id)?.length)),
    new_videos: fresh.length,
    not_shown: fresh.length - leftOutTotal - shown.length,
    left_out_by_checks: leftOutTotal ? leftOut : undefined,
    checks_ignored: ignored.length ? ignored : undefined,
    already_seen: seenBefore,
  };
}
