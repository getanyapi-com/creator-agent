/** The AnyAPI endpoints the agent may call, each pinned to one source at its published price. */
export const BISON = "anonymous-bison-cb2f8f3c";
export const FLAMINGO = "anonymous-flamingo";
export const GIRAFFE = "anonymous-giraffe";

export type Endpoint =
  | "tiktok.search_keyword"
  | "tiktok.search_users"
  | "tiktok.profile"
  | "tiktok.profile_region"
  | "tiktok.profile_videos"
  | "tiktok.video"
  | "tiktok.video_download"
  | "tiktok.video_transcript";

export interface EndpointSpec {
  source: string;
  priceUsd: number;
  /** True when a run may start without it: a missing lane or price makes only this endpoint unavailable. */
  optional?: true;
}

/**
 * Published prices as of 2026-11-20 (`tiktok.search_users` and `tiktok.profile_region` as of 2026-12-05). A live run reserves each call at the price the catalog publishes for its pinned
 * source when the run starts (`prices.ts`), not at these. These price calls in tests and offline re-scoring, and are
 * the figures the tool descriptions state, the budget note's cheapest call and the baseline's inspect check use.
 */
export const ENDPOINTS: Record<Endpoint, EndpointSpec> = {
  "tiktok.search_keyword": { source: BISON, priceUsd: 0.0006 },
  "tiktok.search_users": { source: BISON, priceUsd: 0.0006, optional: true },
  "tiktok.profile": { source: BISON, priceUsd: 0.0004 },
  "tiktok.profile_region": { source: GIRAFFE, priceUsd: 0.0012, optional: true },
  "tiktok.profile_videos": { source: BISON, priceUsd: 0.0006 },
  "tiktok.video": { source: BISON, priceUsd: 0.0004 },
  "tiktok.video_download": { source: BISON, priceUsd: 0.0008 },
  "tiktok.video_transcript": { source: FLAMINGO, priceUsd: 0.0011 },
};

/** `inspect_creator` reads the profile and the post list together. */
export const INSPECT_CREATOR_USD = ENDPOINTS["tiktok.profile"].priceUsd + ENDPOINTS["tiktok.profile_videos"].priceUsd;

export const ANYAPI_BASE_URL = "https://api.getanyapi.com";
