import { contactKey, isEmail, onProfile, type StoredContact } from "../contactStore.ts";
import { normalizeHandle, type Platform } from "../platform.ts";
import { LINK_IN_BIO_HOSTS } from "../linkHosts.ts";
import type { RunOutput } from "../trace.ts";
import { instagramFromLink, instagramFromMention, webUrl } from "./instagram.ts";
import type { RevealedContact } from "./types.ts";

const EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

/** An email as it was found ("ann (at) example dot com", "mailto:ann@example.com?subject=x"), written plainly. */
export function readableEmail(found: string): string {
  const plain = found
    .replace(/^mailto:/i, "")
    .replace(/\?.*$/, "")
    .replace(/\s*[([{<]\s*at\s*[)\]}>]\s*|\s+at\s+/gi, "@")
    .replace(/\s*[([{<]\s*(?:dot|\.)\s*[)\]}>]\s*|\s+dot\s+/gi, ".")
    .replace(/\s+/g, "");
  return EMAIL.test(plain) ? plain : found.trim();
}

const onHost = (host: string, h: string): boolean => host === h || host.endsWith(`.${h}`);

/** The profile link as an http(s) address, unless it is only the Instagram profile `instagram` (already revealed, or the creator's own). */
function profileLink(c: StoredContact, instagram: string | null): string | null {
  if (c.kind !== "link" || !/^https?:\/\//i.test(c.value.trim())) return null;
  const url = webUrl(c.value);
  return url && (instagram === null || instagramFromLink(c.value) !== instagram) ? url.href : null;
}

/** A web address written in the bio: with https://, http:// or www., or on a known link-in-bio host; never a TikTok page. */
function bioLink(c: StoredContact, instagram: string | null): string | null {
  if (c.kind !== "link") return null;
  const v = c.value.trim();
  const url = webUrl(v);
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  const written = /^(?:https?:\/\/|www\.)/i.test(v) || LINK_IN_BIO_HOSTS.some((h) => onHost(host, h));
  if (!written || onHost(host, "tiktok.com")) return null;
  return instagram !== null && instagramFromLink(v) === instagram ? null : url.href;
}

const first = <T>(list: StoredContact[], read: (c: StoredContact) => T | null): T | null => {
  for (const c of list) {
    const got = read(c);
    if (got !== null) return got;
  }
  return null;
};

/**
 * One creator's contact details for a Reveal, from the private record, read only from the creator's
 * public bio and profile link on `platform`: the first email, the first linked Instagram handle, and the link in
 * bio (the profile link first, else a web address written in the bio). Contacts found in captions,
 * transcripts or videos are never offered. The only path by which a contact detail leaves the server.
 * An Instagram creator's own Instagram profile is neither their linked handle nor their link in bio. A TikTok
 * creator's contacts are under the bare handle, as in every run saved before Instagram; an Instagram creator's
 * never are.
 */
export function revealContact(run: RunOutput, handle: string, platform: Platform = "tiktok"): RevealedContact {
  const h = normalizeHandle(handle);
  const own = (run.contacts[contactKey(h, platform)] ?? []).filter(onProfile);
  const email = first(own, (c) => (isEmail(c) ? readableEmail(c.value) : null));
  const linked = (): string | null =>
    first(own, (c) => (c.kind === "link" ? instagramFromLink(c.value) : null)) ?? first(own, (c) => (c.source === "bio" && c.kind === "messenger" ? instagramFromMention(c.value) : null));
  const instagram = platform === "instagram" ? null : linked();
  const notLink = platform === "instagram" ? h : instagram;
  const linkInBio = first(own, (c) => (c.source === "profile_link" ? profileLink(c, notLink) : null)) ?? first(own, (c) => (c.source === "bio" ? bioLink(c, notLink) : null));
  return { handle: h, email, linkInBio, instagram };
}
