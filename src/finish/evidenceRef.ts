import type { EvidenceStore } from "../evidence.ts";
import { instagramShortcode, normalizeHandle, videoPlatform, type Platform } from "../platform.ts";
import { captionText, commentsText, watchText } from "./evidenceText.ts";

export type EvidenceKind = "video" | "creator" | "transcript" | "watch" | "comments";

export interface EvidenceRef {
  kind: EvidenceKind;
  id: string;
  platform: Platform;
  author: string;
  /** The text this evidence holds (a caption, bio, transcript, observations or sampled comments); empty when it holds none. */
  text: string;
}

/** How the tools name a creator's profile as evidence: `@handle` on TikTok, `ig:@handle` on Instagram. */
export function creatorRef(platform: Platform, handle: string): string {
  return platform === "instagram" ? `ig:@${normalizeHandle(handle)}` : `@${normalizeHandle(handle)}`;
}

/**
 * The creator a reference names: `tt:@handle`, `ig:@handle`, or `@handle` on `defaultPlatform`; null when it
 * names none.
 */
export function parseCreatorRef(ref: string, defaultPlatform: Platform): { platform: Platform; handle: string } | null {
  const m = /^(?:(tt|ig):)?@([A-Za-z0-9._]{1,30})$/i.exec(ref.trim());
  if (!m?.[2]) return null;
  const platform: Platform = m[1] ? (m[1].toLowerCase() === "ig" ? "instagram" : "tiktok") : defaultPlatform;
  return { platform, handle: normalizeHandle(m[2]) };
}

/** A video id: TikTok's digits or an Instagram "reel:<shortcode>". */
export function isVideoId(id: string): boolean {
  return /^\d+$/.test(id) || instagramShortcode(id) !== null;
}

/**
 * Resolves an evidence id as the tools show them: a video id (digits or `reel:<shortcode>`), a creator's profile
 * (`@handle` on `defaultPlatform`, the citing creator's network, or `tt:@handle` / `ig:@handle`), `t:<video id>`
 * for a transcript, `w:<video id>` for a watched video, `c:<video id>` for its sampled comments. Null when nothing
 * was stored.
 */
export function resolveEvidence(store: EvidenceStore, evidenceId: string, defaultPlatform: Platform = "tiktok"): EvidenceRef | null {
  const id = evidenceId.trim();
  const named = parseCreatorRef(id, defaultPlatform);
  if (named) {
    const creator = store.getCreator(named.handle, named.platform);
    return creator ? { kind: "creator", id: creatorRef(named.platform, creator.handle), platform: named.platform, author: creator.handle, text: creator.bio } : null;
  }
  const prefixed = /^([twc]):(.+)$/.exec(id);
  if (prefixed?.[1] && prefixed[2] && isVideoId(prefixed[2])) {
    const video = store.getVideo(prefixed[2]);
    if (!video) return null;
    const platform = videoPlatform(video.id);
    if (prefixed[1] === "t") {
      const t = store.getTranscript(video.id);
      return t ? { kind: "transcript", id, platform, author: video.author, text: t.text ?? "" } : null;
    }
    if (prefixed[1] === "c") {
      const c = store.getComments(video.id);
      return c ? { kind: "comments", id, platform, author: video.author, text: commentsText(c) } : null;
    }
    const w = store.getWatch(video.id);
    return w ? { kind: "watch", id, platform, author: video.author, text: watchText(w) } : null;
  }
  const video = isVideoId(id) ? store.getVideo(id) : undefined;
  return video ? { kind: "video", id, platform: videoPlatform(video.id), author: normalizeHandle(video.author), text: captionText(video) } : null;
}
