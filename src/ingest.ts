import type { ContactStore } from "./contactStore.ts";
import type { Contact } from "./contacts.ts";
import type { CreatorRow, VideoRow } from "./evidence.ts";
import { isMediaUrl } from "./mediaUrl.ts";
import { validHandleFor, videoUrl } from "./platform.ts";
import { cleanText } from "./untrusted.ts";

export type Raw = Record<string, unknown>;

const REGION = /^[A-Z]{2}$/;

/** A region is a two-letter country code or unknown (round 4, A3). */
function region(value: unknown): string | null {
  const r = typeof value === "string" ? value.trim().toUpperCase() : "";
  return REGION.test(r) ? r : null;
}

export function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function bool(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

export function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Hashtags are TikTok and Instagram text too: one that held a contact detail is dropped and the detail kept apart. */
export function hashtags(value: unknown, sink: (found: Contact[]) => void): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((t): t is string => typeof t === "string").filter((t) => cleanText(t, Infinity, sink) === t.trim());
}

/**
 * A follower count of 0 is read as unknown: a failed profile read returned `followers: 0` for a
 * creator who has 435 (round 2 review, 2026-11-20).
 */
export function followers(value: unknown): number | null {
  const n = num(value);
  return n === 0 ? null : n;
}

/** A media link kept for the web app only when it is on a TikTok or Instagram media host. */
export function mediaLink(value: unknown): string | null {
  return typeof value === "string" && isMediaUrl(value) ? value : null;
}

/** The objects in a response's list; anything else in it is dropped. */
export function rowObjects(rows: unknown): Raw[] {
  return Array.isArray(rows) ? rows.filter((r): r is Raw => typeof r === "object" && r !== null) : [];
}

/** The list of rows in an AnyAPI listing response (`data.videos`). */
export function listRows(data: Raw | null): Raw[] {
  return rowObjects(data?.videos);
}

/** The videos in a `tiktok.hashtag_videos` response (`data.items`). */
export function hashtagListRows(data: Raw | null): Raw[] {
  return rowObjects(data?.items);
}

/** The slideshows in a `tiktok.search_photos` response (`data.posts`). */
export function photoListRows(data: Raw | null): Raw[] {
  return rowObjects(data?.posts);
}

/**
 * Turns a raw TikTok video row into evidence, routing any contact detail to the contact store. The
 * video link is always built by the code, so no link from the response reaches the answer.
 */
export function toVideoRow(raw: Raw, foundBy: string | null, contacts: ContactStore): VideoRow | null {
  const id = str(raw.id);
  const author = validHandleFor("tiktok", str(raw.author) || str(raw.authorHandle));
  if (!/^\d+$/.test(id) || author === null) return null;
  const sink = (found: Contact[]): void => contacts.add(author, found, "caption");
  return {
    id,
    author,
    url: videoUrl("tiktok", author, id),
    views: num(raw.views),
    likes: num(raw.likes),
    comments: num(raw.comments),
    shares: num(raw.shares),
    saves: num(raw.saves),
    createdUtc: num(raw.createdUtc),
    region: region(raw.region),
    paidLabel: bool(raw.paidPartnership),
    isPinned: bool(raw.isPinned),
    durationSeconds: num(raw.durationSeconds),
    caption: cleanText(str(raw.caption), Infinity, sink),
    hashtags: hashtags(raw.hashtags, sink),
    foundBy: foundBy ? [foundBy] : [],
    image: mediaLink(raw.image),
  };
}

/**
 * A `tiktok.hashtag_videos` row as evidence, found by `#<hashtag>`. It names its fields apart from the other
 * listings (`text`, `playCount`...); its video file link is not kept, as nothing reads it.
 */
export function toHashtagVideoRow(raw: Raw, hashtag: string, contacts: ContactStore): VideoRow | null {
  const listed = { id: raw.id, authorHandle: raw.authorHandle, caption: raw.text, views: raw.playCount, likes: raw.likeCount, comments: raw.commentCount, shares: raw.shareCount, saves: raw.collectCount };
  return toVideoRow({ ...listed, createdUtc: raw.createdUtc, durationSeconds: raw.durationSeconds, hashtags: raw.hashtags, image: raw.image }, `#${hashtag}`, contacts);
}

/** The slide image links of a slideshow, in order; a link off TikTok's media hosts is dropped. */
function slideLinks(images: unknown): string[] {
  return rowObjects(images)
    .map((img) => mediaLink(img.image))
    .filter((url): url is string => url !== null);
}

/** The slide image links in a `tiktok.photos` response (`data.images`); they expire within hours. */
export function extractSlideUrls(data: Raw | null): string[] {
  return slideLinks(data?.images);
}

/**
 * A `tiktok.search_photos` row as a photo slideshow's evidence, with its slide links for watching it this run.
 * Its own title and caption read as one caption; its cover is the first slide.
 */
export function toPhotoPostRow(raw: Raw, foundBy: string | null, contacts: ContactStore): { row: VideoRow; slideUrls: string[] } | null {
  const parts = [...new Set([str(raw.title).trim(), str(raw.caption).trim()].filter((t) => t !== ""))];
  const counts = { views: raw.views, likes: raw.likes, comments: raw.comments, shares: raw.shares, saves: raw.saves };
  const base = toVideoRow({ id: raw.id, author: raw.author, caption: parts.join(" - "), ...counts, createdUtc: raw.createdUtc, hashtags: raw.hashtags }, foundBy, contacts);
  if (base === null) return null;
  const slideUrls = slideLinks(raw.images);
  return { row: { ...base, kind: "photo", url: videoUrl("tiktok", base.author, base.id, "photo"), image: slideUrls[0] ?? null }, slideUrls };
}

/**
 * The profile link (`tiktok.profile`, `instagram.profile`) is a contact, never evidence. An http(s) address is kept whole,
 * never run through the cleaner, which would replace an email in its query with the placeholder; any
 * other value (a mailto: link, an email) goes through the cleaner for the contacts it holds.
 */
export function profileLink(raw: string, sink: (found: Contact[]) => void): void {
  const v = raw.trim();
  const url = /^https?:\/\//i.test(v) ? URL.parse(v) : null;
  if (url) sink([{ kind: "link", value: v }]);
  else cleanText(v, Infinity, sink);
}

/**
 * Turns a raw TikTok profile into evidence; the bio is cleaned and its contacts kept apart. Null when
 * the handle breaks TikTok's handle rules: the row is dropped at ingest.
 */
export function toCreatorRow(raw: Raw, handle: string, contacts: ContactStore, sampled: string[]): CreatorRow | null {
  const h = validHandleFor("tiktok", str(raw.handle) || handle);
  if (h === null) return null;
  const sink = (found: Contact[]): void => contacts.add(h, found, "bio");
  const bio = cleanText(str(raw.bio), Infinity, sink);
  profileLink(str(raw.externalUrl), (found) => contacts.add(h, found, "profile_link"));
  return {
    handle: h,
    followers: followers(raw.followers),
    likes: num(raw.likes),
    videoCount: num(raw.videos),
    verified: bool(raw.verified),
    bio,
    avatarUrl: mediaLink(raw.avatarUrl),
    hasPublicEmail: contacts.hasEmail(h),
    sampledVideoIds: sampled,
  };
}
