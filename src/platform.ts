/** The networks the agent researches, and how a creator and a video are named on each so the two never collide. */
export type Platform = "tiktok" | "instagram";

export const PLATFORMS: readonly Platform[] = ["tiktok", "instagram"];

/** A TikTok post is a video or a photo slideshow; every Instagram reel is a video. */
export type MediaKind = "video" | "photo";

export function normalizeHandle(handle: string): string {
  return handle.trim().replace(/^@/, "").toLowerCase();
}

/** A creator's key across stores: "tiktok:ann" and "instagram:ann" are two people. */
export function creatorKey(platform: Platform, handle: string): string {
  return `${platform}:${normalizeHandle(handle)}`;
}

/** The creator a key names; a bare handle is a TikTok creator, as runs saved before Instagram were keyed. */
export function parseCreatorKey(key: string): { platform: Platform; handle: string } {
  const m = /^(tiktok|instagram):(.*)$/.exec(key);
  return m ? { platform: m[1] as Platform, handle: normalizeHandle(m[2] ?? "") } : { platform: "tiktok", handle: normalizeHandle(key) };
}

/** Instagram's shortcodes, as seen in reel links: letters, digits, "_" and "-". */
export const INSTAGRAM_SHORTCODE = /^[A-Za-z0-9_-]{4,40}$/;

/**
 * An Instagram reel's id in evidence: "reel:<shortcode>". Never "ig:", which the contact cleaner reads as a
 * messenger handle ("ig: ann"); TikTok ids stay bare digits.
 */
export function instagramReelId(shortcode: string): string {
  return `reel:${shortcode}`;
}

/** The shortcode of a "reel:<shortcode>" id, or null when the id is not one. */
export function instagramShortcode(id: string): string | null {
  const m = /^reel:(.*)$/.exec(id);
  return m?.[1] !== undefined && INSTAGRAM_SHORTCODE.test(m[1]) ? m[1] : null;
}

export function videoPlatform(id: string): Platform {
  return id.startsWith("reel:") ? "instagram" : "tiktok";
}

export function profileUrl(platform: Platform, handle: string): string {
  const h = normalizeHandle(handle);
  return platform === "instagram" ? `https://www.instagram.com/${h}/` : `https://www.tiktok.com/@${h}`;
}

/** A post's page, built by the code from a checked handle and id; an Instagram id must be "reel:<shortcode>". */
export function videoUrl(platform: Platform, author: string, id: string, kind: MediaKind = "video"): string {
  if (platform === "tiktok") return `https://www.tiktok.com/@${author}/${kind === "photo" ? "photo" : "video"}/${id}`;
  const shortcode = instagramShortcode(id);
  if (shortcode === null) throw new Error(`not an Instagram reel id: ${id}`);
  return `https://www.instagram.com/reel/${shortcode}/`;
}

/** TikTok usernames: 2 to 24 letters, digits, underscores and periods (TikTok's username rules). */
const TIKTOK_HANDLE = /^[a-z0-9._]{2,24}$/;

/** Instagram's username rules: letters, digits, dots and underscores, at most 30, no dot at either end. */
const INSTAGRAM_HANDLE = /^[a-z0-9_](?:[a-z0-9._]{0,28}[a-z0-9_])?$/;

/** Whether an already lowercased handle without its "@" keeps Instagram's username rules; any word that does is a handle. */
export function isValidInstagramHandle(raw: string): boolean {
  return INSTAGRAM_HANDLE.test(raw) && !raw.includes("..");
}

/** A handle from a response or a tool call, lowercased, or null when it breaks the platform's rules (round 4, A3). */
export function validHandleFor(platform: Platform, raw: string): string | null {
  const h = normalizeHandle(raw);
  const ok = platform === "instagram" ? isValidInstagramHandle(h) : TIKTOK_HANDLE.test(h);
  return ok ? h : null;
}

/** Names `instagram.account_about` returns that differ from the English region names `Intl` gives. */
const COUNTRY_ALIASES: Record<string, string> = {
  "czech republic": "CZ",
  turkey: "TR",
  macau: "MO",
  macao: "MO",
  "hong kong": "HK",
};

const fold = (name: string): string =>
  name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

let regions: { codes: Set<string>; byName: Map<string, string> } | null = null;

/**
 * Every current two-letter region `Intl` names in English, and each name's code; built once. A retired code
 * `Intl` still names ("UK", "SU", "DD") is left out, or it would take its successor's name ("Russia" as "SU").
 */
function regionTable(): { codes: Set<string>; byName: Map<string, string> } {
  if (regions) return regions;
  const names = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
  const codes = new Set<string>();
  const byName = new Map<string, string>();
  const A = "A".charCodeAt(0);
  for (let i = 0; i < 26; i += 1) {
    for (let j = 0; j < 26; j += 1) {
      const code = String.fromCharCode(A + i, A + j);
      const name = names.of(code);
      if (!name || name === code || Intl.getCanonicalLocales(`und-${code}`)[0] !== `und-${code}`) continue;
      codes.add(code);
      byName.set(fold(name), code);
    }
  }
  for (const [name, code] of Object.entries(COUNTRY_ALIASES)) byName.set(fold(name), code);
  regions = { codes, byName };
  return regions;
}

/** A country as a two-letter code, from a code ("US") or an English name ("United States"); null when unknown. */
export function countryNameToIso2(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const table = regionTable();
  if (/^[A-Za-z]{2}$/.test(v)) return table.codes.has(v.toUpperCase()) ? v.toUpperCase() : null;
  return table.byName.get(fold(v)) ?? null;
}
