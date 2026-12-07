import type { Platform } from "./platform.ts";

/** The AnyAPI endpoints the agent may call, each pinned to one source at its published price. */
export const BISON = "anonymous-bison-cb2f8f3c";
export const FLAMINGO = "anonymous-flamingo";
export const GIRAFFE = "anonymous-giraffe";
export const LYNX = "anonymous-lynx";
export const QUOKKA = "anonymous-quokka";
export const CHAMELEON = "anonymous-chameleon-6403d3f5";
export const BADGER = "anonymous-badger";
export const TIGER = "anonymous-tiger";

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

export interface EndpointSpec {
  source: string;
  priceUsd: number;
  /** True when a run may start without it: a missing lane or price makes only this endpoint unavailable. */
  optional?: true;
}

/**
 * Published prices as of 2026-11-20 (`tiktok.search_users` and `tiktok.profile_region` as of 2026-12-05; the
 * Instagram endpoints, `tiktok.video` on its current source and the hashtag, comment and photo endpoints as of
 * 2026-12-06). Every Instagram endpoint is optional: a run that cannot price one still researches TikTok. A live
 * run reserves each call at the price the catalog publishes for its pinned source when the run starts
 * (`prices.ts`), not at these. These price calls in tests and offline re-scoring, and are the figures the tool descriptions state, the budget note's cheapest call and the baseline's inspect check use.
 */
export const ENDPOINTS: Record<Endpoint, EndpointSpec> = {
  "tiktok.search_keyword": { source: BISON, priceUsd: 0.0006 },
  "tiktok.search_users": { source: BISON, priceUsd: 0.0006, optional: true },
  "tiktok.profile": { source: BISON, priceUsd: 0.0004 },
  "tiktok.profile_region": { source: GIRAFFE, priceUsd: 0.0012, optional: true },
  "tiktok.profile_videos": { source: BISON, priceUsd: 0.0006 },
  "tiktok.video": { source: FLAMINGO, priceUsd: 0.00028, optional: true },
  "tiktok.video_download": { source: BISON, priceUsd: 0.0008 },
  "tiktok.video_transcript": { source: FLAMINGO, priceUsd: 0.0011 },
  "tiktok.hashtag_videos": { source: BADGER, priceUsd: 0.0012, optional: true },
  "tiktok.video_comments": { source: BISON, priceUsd: 0.00051, optional: true },
  "tiktok.search_photos": { source: TIGER, priceUsd: 0.0012, optional: true },
  "tiktok.photos": { source: TIGER, priceUsd: 0.0012, optional: true },
  "instagram.reels_search": { source: LYNX, priceUsd: 0.00188, optional: true },
  "instagram.profile": { source: QUOKKA, priceUsd: 0.00056, optional: true },
  "instagram.user_reels": { source: QUOKKA, priceUsd: 0.0008, optional: true },
  "instagram.post": { source: QUOKKA, priceUsd: 0.0005, optional: true },
  "instagram.media_transcript": { source: GIRAFFE, priceUsd: 0.0012, optional: true },
  "instagram.account_about": { source: CHAMELEON, priceUsd: 0.0022, optional: true },
  "instagram.hashtag_top_posts": { source: LYNX, priceUsd: 0.00188, optional: true },
  "instagram.post_comments": { source: QUOKKA, priceUsd: 0.00065, optional: true },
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
