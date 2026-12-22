import type { Platform } from "./platform.ts";

/** The AnyAPI endpoints the agent may call. */
export type Endpoint =
  | "tiktok.search_keyword"
  | "tiktok.search_users"
  | "tiktok.profile"
  | "tiktok.profile_region"
  | "tiktok.profile_videos"
  | "tiktok.video"
  | "tiktok.video_download"
  | "tiktok.video_transcript"
  | "tiktok.hashtag_videos"
  | "tiktok.video_comments"
  | "tiktok.search_photos"
  | "tiktok.photos"
  | "instagram.reels_search"
  | "instagram.profile"
  | "instagram.user_reels"
  | "instagram.post"
  | "instagram.media_transcript"
  | "instagram.account_about"
  | "instagram.hashtag_top_posts"
  | "instagram.post_comments";

/**
 * The most one call to each endpoint may cost: what a call reserves before it is sent, and the ceiling it gives AnyAPI
 * (`max_cost_usd`), which then charges no more. No source is named: AnyAPI serves a call from the cheapest source that
 * works and asks the next when one fails. Each call used to be pinned to one source, whose price was looked up by its id
 * before every question, and no question could start when an id, a price or a source changed (2026-12-05, 06 and 08).
 * The tool descriptions, the budget note's cheapest call and the baseline's inspect check state these figures too.
 */
export const ENDPOINTS: Record<Endpoint, { priceUsd: number }> = {
  "tiktok.search_keyword": { priceUsd: 0.0006 },
  "tiktok.search_users": { priceUsd: 0.0006 },
  "tiktok.profile": { priceUsd: 0.0004 },
  "tiktok.profile_region": { priceUsd: 0.0012 },
  "tiktok.profile_videos": { priceUsd: 0.0006 },
  "tiktok.video": { priceUsd: 0.00028 },
  "tiktok.video_download": { priceUsd: 0.0008 },
  "tiktok.video_transcript": { priceUsd: 0.0011 },
  "tiktok.hashtag_videos": { priceUsd: 0.0012 },
  "tiktok.video_comments": { priceUsd: 0.00051 },
  "tiktok.search_photos": { priceUsd: 0.0012 },
  "tiktok.photos": { priceUsd: 0.0012 },
  "instagram.reels_search": { priceUsd: 0.00188 },
  "instagram.profile": { priceUsd: 0.00056 },
  "instagram.user_reels": { priceUsd: 0.0008 },
  "instagram.post": { priceUsd: 0.0005 },
  "instagram.media_transcript": { priceUsd: 0.0012 },
  "instagram.account_about": { priceUsd: 0.0022 },
  "instagram.hashtag_top_posts": { priceUsd: 0.00188 },
  "instagram.post_comments": { priceUsd: 0.00065 },
};

/** The network an endpoint reads. */
export function endpointPlatform(endpoint: Endpoint): Platform {
  return endpoint.startsWith("instagram.") ? "instagram" : "tiktok";
}

/** `inspect_creator` reads the profile and the post list together. */
export const INSPECT_CREATOR_USD = ENDPOINTS["tiktok.profile"].priceUsd + ENDPOINTS["tiktok.profile_videos"].priceUsd;

/** On Instagram it reads the profile and the recent reels together. */
export const INSPECT_INSTAGRAM_CREATOR_USD = ENDPOINTS["instagram.profile"].priceUsd + ENDPOINTS["instagram.user_reels"].priceUsd;

export const ANYAPI_BASE_URL = "https://api.getanyapi.com";
