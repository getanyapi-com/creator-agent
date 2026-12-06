import { INSTAGRAM_SHORTCODE, instagramReelId, instagramShortcode, PLATFORMS, validHandleFor, type Platform } from "../platform.ts";

/** Validation of the arguments a model passes to a tool: a handle, a query, an id, nothing else. */
export class ArgError extends Error {}

export type Args = Record<string, unknown>;

const VIDEO_ID = /^\d+$/;
const VIDEO_URL = /^https:\/\/(?:www\.|m\.)?tiktok\.com\/@([A-Za-z0-9._]{2,24})\/video\/(\d+)(?:[/?#].*)?$/;
const REEL_URL = /^https:\/\/(?:www\.)?instagram\.com\/(?:reel|reels|p)\/([^/?#]+)\/?(?:[?#].*)?$/;
/** One line of plain words: no markup and no line breaks. */
const QUERY = /^[^\n\r<>{}]+$/;
export const SORTS = ["relevance", "most-liked", "date-posted"] as const;
/** The `datePosted` values `tiktok.search_keyword` documents as filtering; Instagram's search is filtered by the code. */
export const DAYS = [0, 1, 7, 30, 90, 180] as const;

const NAMES: Record<Platform, string> = { tiktok: "TikTok", instagram: "Instagram" };

/** The network a call reads: the only one the question allows, or the one named, which must be allowed. */
export function platformArg(args: Args, allowed: ReadonlySet<Platform>): Platform {
  const raw = args.platform;
  const only = allowed.size === 1 ? [...allowed][0] : undefined;
  if ((raw === undefined || raw === "") && only) return only;
  const platform = PLATFORMS.find((p) => p === raw);
  if (!platform) throw new ArgError(`platform must be one of ${[...allowed].join(", ")}`);
  if (!allowed.has(platform)) throw new ArgError(`${NAMES[platform]} is not part of this question; use ${[...allowed].map((p) => NAMES[p]).join(" or ")}`);
  return platform;
}

export function handleArg(args: Args, platform: Platform, key = "handle"): string {
  const raw = typeof args[key] === "string" ? (args[key] as string) : "";
  const handle = validHandleFor(platform, raw);
  if (handle === null) throw new ArgError(`${key} must be a ${NAMES[platform]} handle`);
  return handle;
}

export function queryArg(args: Args): string {
  const raw = typeof args.query === "string" ? args.query.trim() : "";
  if (!QUERY.test(raw)) throw new ArgError("query must be a short search phrase");
  return raw;
}

export function sortArg(args: Args): (typeof SORTS)[number] {
  const raw = args.sort ?? "relevance";
  if (!SORTS.includes(raw as (typeof SORTS)[number])) throw new ArgError(`sort must be one of ${SORTS.join(", ")}`);
  return raw as (typeof SORTS)[number];
}

export function daysArg(args: Args): (typeof DAYS)[number] {
  const raw = args.days ?? 30;
  const value = typeof raw === "string" ? Number(raw) : raw;
  if (!DAYS.includes(value as (typeof DAYS)[number])) throw new ArgError(`days must be one of ${DAYS.join(", ")}`);
  return value as (typeof DAYS)[number];
}

export interface VideoRef {
  id: string;
  platform: Platform;
  author: string | null;
}

/** A TikTok video id or URL (id and author read from it), or an Instagram reel id ("reel:<shortcode>") or reel URL. */
export function videoArg(args: Args): VideoRef {
  const raw = typeof args.video === "string" ? args.video.trim() : "";
  if (VIDEO_ID.test(raw)) return { id: raw, platform: "tiktok", author: null };
  if (instagramShortcode(raw) !== null) return { id: raw, platform: "instagram", author: null };
  const match = VIDEO_URL.exec(raw);
  if (match?.[1] && match[2]) return { id: match[2], platform: "tiktok", author: match[1].toLowerCase() };
  const reel = REEL_URL.exec(raw)?.[1];
  if (reel !== undefined && INSTAGRAM_SHORTCODE.test(reel)) return { id: instagramReelId(reel), platform: "instagram", author: null };
  throw new ArgError("video must be a video id (a TikTok id or reel:<shortcode>), a TikTok video URL or an Instagram reel URL");
}
