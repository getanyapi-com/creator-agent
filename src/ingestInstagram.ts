import type { ContactStore } from "./contactStore.ts";
import type { Contact } from "./contacts.ts";
import type { CreatorRow, VideoRow } from "./evidence.ts";
import { bool, followers, hashtags, mediaLink, num, profileLink, str, type Raw } from "./ingest.ts";
import { INSTAGRAM_SHORTCODE, instagramReelId, validHandleFor, videoUrl } from "./platform.ts";
import { cleanText } from "./untrusted.ts";

/** The reels in an Instagram listing response (`instagram.reels_search`, `instagram.user_reels`: `data.reels`). */
export function instagramListRows(data: Raw | null): Raw[] {
  const rows = data?.reels;
  return Array.isArray(rows) ? rows.filter((r): r is Raw => typeof r === "object" && r !== null) : [];
}

/** The first media item of a `user_reels` row, which carries its cover (`url`) and its file (`videoUrl`). */
function firstMedia(raw: Raw): Raw {
  const first: unknown = Array.isArray(raw.media) ? raw.media[0] : undefined;
  return typeof first === "object" && first !== null ? (first as Raw) : {};
}

/**
 * Turns a raw reel into evidence, from any of the three shapes Instagram's endpoints answer with: a search row
 * (`username`, `thumbnail`, `videoUrl`), a profile's reel (`username`, `media[0].url`, `media[0].videoUrl`) or one
 * post (`owner`, `displayUrl`, `videoUrl`, `plays`). Contact details in the caption go to the contact store; the
 * page link is built by the code. `videoUrl` is the reel's file on a media host, for watching it this run only:
 * it expires and is never stored. A reel whose counts its creator hid has its likes and views unknown.
 */
export function toInstagramReelRow(raw: Raw, foundBy: string | null, contacts: ContactStore): { row: VideoRow; videoUrl: string | null } | null {
  const shortcode = str(raw.shortcode);
  const author = validHandleFor("instagram", str(raw.username) || str(raw.owner));
  if (!INSTAGRAM_SHORTCODE.test(shortcode) || author === null) return null;
  const sink = (found: Contact[]): void => contacts.add(author, found, "caption", "instagram");
  const media = firstMedia(raw);
  const hidden = raw.countsHidden === true;
  const id = instagramReelId(shortcode);
  const row: VideoRow = {
    platform: "instagram",
    id,
    author,
    url: videoUrl("instagram", author, id),
    views: hidden ? null : (num(raw.views) ?? num(raw.plays)),
    likes: hidden ? null : num(raw.likes),
    comments: num(raw.comments),
    shares: num(raw.reshares),
    saves: null,
    createdUtc: num(raw.createdUtc),
    region: null,
    paidLabel: bool(raw.paidPartnership),
    isPinned: bool(raw.isPinned),
    durationSeconds: num(raw.durationSeconds),
    caption: cleanText(str(raw.caption), Infinity, sink),
    hashtags: hashtags(raw.hashtags, sink),
    foundBy: foundBy ? [foundBy] : [],
    image: mediaLink(raw.thumbnail) ?? mediaLink(media.url) ?? mediaLink(raw.displayUrl),
  };
  return { row, videoUrl: mediaLink(raw.videoUrl) ?? mediaLink(media.videoUrl) };
}

/**
 * Turns a raw Instagram profile (`instagram.profile`) into evidence; the bio is cleaned and its contacts, with
 * the profile link, kept apart under the creator's Instagram key. Null when the handle breaks Instagram's rules.
 */
export function toInstagramCreatorRow(raw: Raw, handle: string, contacts: ContactStore, sampled: string[]): CreatorRow | null {
  const h = validHandleFor("instagram", str(raw.handle) || handle);
  if (h === null) return null;
  const bio = cleanText(str(raw.bio), Infinity, (found) => contacts.add(h, found, "bio", "instagram"));
  profileLink(str(raw.externalUrl), (found) => contacts.add(h, found, "profile_link", "instagram"));
  return {
    platform: "instagram",
    handle: h,
    followers: followers(raw.followers),
    likes: null,
    videoCount: num(raw.posts),
    verified: bool(raw.verified),
    bio,
    avatarUrl: mediaLink(raw.avatarUrl),
    hasPublicEmail: contacts.hasEmail(h, "instagram"),
    sampledVideoIds: sampled,
  };
}
