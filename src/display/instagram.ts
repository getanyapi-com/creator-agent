/**
 * Reading an Instagram handle a creator linked from their own profile: an instagram.com profile link,
 * or a bio line naming Instagram ("IG: @ann.creates"). Strict, so an ordinary word after the
 * network's name is never taken for a handle.
 */

/** Instagram's username rules: letters, digits, dots and underscores, at most 30, no dot at either end. */
const USERNAME = /^[a-z0-9_](?:[a-z0-9._]{0,28}[a-z0-9_])?$/;

/** Words that follow a network's name in a bio and are not a handle there. */
const NOT_HANDLES = new Set(["gram", "reels", "stories", "bio", "link", "dm", "page", "account", "is", "in", "on", "for", "and", "the", "my"]);

/** instagram.com paths that are not a profile. */
const NOT_PROFILES = new Set(["p", "reel", "reels", "stories", "explore", "accounts", "tv", "direct", "about", "legal", "share", "channel", "ar", "lite", "s", "tags", "locations"]);

const INSTAGRAM_HOSTS = new Set(["instagram.com", "www.instagram.com", "m.instagram.com"]);

const NETWORK = "(?:instagram|insta|ig)";
/** "IG: @ann", "Instagram = ann", "insta @ann", "Instagram - ann", "IG follow @ann". */
const LEADING = [
  new RegExp(String.raw`^${NETWORK}\s*[:=]\s*@?([a-z0-9._]+)$`, "i"),
  new RegExp(String.raw`^${NETWORK}\b\W{0,4}(?:\w+\s+){0,2}@([a-z0-9._]+)$`, "i"),
  new RegExp(String.raw`^${NETWORK}[^\p{L}\p{N}\n]{1,4}([a-z0-9._]+)$`, "iu"),
];
/** "@ann on instagram", "dm me at ann on my ig". */
const TRAILING = new RegExp(String.raw`(?:^|\s)@?([a-z0-9._]+)\s+(?:on|at|via|in)\s+(?:my\s+)?${NETWORK}$`, "i");

/** A handle by Instagram's rules, lowercased and without its @; null when it breaks them or is a common word. */
export function instagramHandle(raw: string): string | null {
  const h = raw.replace(/^@/, "").toLowerCase();
  return USERNAME.test(h) && !h.includes("..") && !NOT_HANDLES.has(h) ? h : null;
}

/** A web address as written ("instagram.com/ann", "www.x.com"), parsed with https assumed; null when it is not an http(s) address. */
export function webUrl(raw: string): URL | null {
  const v = raw.trim();
  const url = URL.parse(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(v) ? v : `https://${v}`);
  return url && (url.protocol === "https:" || url.protocol === "http:") ? url : null;
}

/** The handle an instagram.com profile link points to; null for any other link or an Instagram page that is not a profile. */
export function instagramFromLink(raw: string): string | null {
  const url = webUrl(raw);
  if (!url || !INSTAGRAM_HOSTS.has(url.hostname.toLowerCase())) return null;
  const first = url.pathname.split("/").filter(Boolean)[0] ?? "";
  return NOT_PROFILES.has(first.toLowerCase()) ? null : instagramHandle(first);
}

/** The handle a bio line naming Instagram gives; null when the line names another network or no valid handle. */
export function instagramFromMention(raw: string): string | null {
  const v = raw.trim();
  for (const re of [...LEADING, TRAILING]) {
    const m = re.exec(v);
    if (m?.[1]) return instagramHandle(m[1]);
  }
  return null;
}
