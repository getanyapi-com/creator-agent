import { instagramShortcode, type Platform } from "../../../src/platform.ts";

export { creatorKey, instagramShortcode, PLATFORMS as PLATFORM_ORDER, type MediaKind, type Platform } from "../../../src/platform.ts";

/** The network as a person reads it. */
export function platformName(platform: Platform): string {
  return platform === "instagram" ? "Instagram" : "TikTok";
}

/**
 * The name a creator's saved avatar is kept under: avatar-<handle> on TikTok, as every run saved before Instagram
 * was, and avatar-ig-<handle> on Instagram. TikTok handles hold no "-", so the two never collide.
 */
export function avatarName(platform: Platform, handle: string): string {
  return platform === "instagram" ? `avatar-ig-${handle}` : `avatar-${handle}`;
}

/** The name a video's saved cover is kept under: video-<id> on TikTok, video-ig-<shortcode> for an Instagram reel ("reel:<shortcode>"). */
export function coverName(id: string): string {
  const shortcode = instagramShortcode(id);
  return shortcode === null ? `video-${id}` : `video-ig-${shortcode}`;
}
