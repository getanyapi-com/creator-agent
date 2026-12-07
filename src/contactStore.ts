import type { Contact } from "./contacts.ts";
import { creatorKey, normalizeHandle, type Platform } from "./platform.ts";

/** Where a contact detail was found: the bio, the profile link, a caption or hashtag, a transcript, or the video itself. */
export type ContactSource = "bio" | "profile_link" | "caption" | "transcript" | "video";

export interface StoredContact extends Contact {
  source: ContactSource;
}

/** Contact details found in TikTok and Instagram text, kept apart from evidence and never shown to a model. */
export interface ContactStore {
  add(handle: string, contacts: Contact[], source: ContactSource, platform?: Platform): void;
  hasEmail(handle: string, platform?: Platform): boolean;
  count(): number;
  snapshot(): Record<string, StoredContact[]>;
}

export function isEmail(c: Contact): boolean {
  return c.kind === "email" || /^mailto:/i.test(c.value);
}

/** Whether a contact is on the creator's own public profile: the bio or the profile link, never a caption, transcript or video. */
export function onProfile(c: StoredContact): boolean {
  return c.source === "bio" || c.source === "profile_link";
}

/**
 * A creator's key in the record: the bare handle on TikTok, as every run saved before Instagram has it, and
 * "instagram:<handle>" on Instagram. A TikTok handle never holds ":", so the two never collide.
 */
export function contactKey(handle: string, platform: Platform): string {
  return platform === "tiktok" ? normalizeHandle(handle) : creatorKey(platform, handle);
}

const sameContact = (a: StoredContact, b: StoredContact): boolean => a.kind === b.kind && a.value === b.value && a.source === b.source;

/**
 * Contacts found this run come first, in the order found, ahead of those an earlier turn of the thread found
 * (`hydrate`), so a Reveal reads the newest; an earlier one the same in kind, value and source is kept once.
 */
export class MemoryContactStore implements ContactStore {
  readonly #byCreator = new Map<string, StoredContact[]>();
  readonly #earlier = new Map<string, StoredContact[]>();

  hydrate(contacts: Record<string, StoredContact[]>): void {
    for (const [key, list] of Object.entries(contacts)) this.#earlier.set(key, [...(this.#earlier.get(key) ?? []), ...list]);
  }

  add(handle: string, contacts: Contact[], source: ContactSource, platform: Platform = "tiktok"): void {
    const key = contactKey(handle, platform);
    this.#byCreator.set(key, [...(this.#byCreator.get(key) ?? []), ...contacts.map((c) => ({ ...c, source }))]);
  }

  #list(key: string): StoredContact[] {
    const current = this.#byCreator.get(key) ?? [];
    return [...current, ...(this.#earlier.get(key) ?? []).filter((old) => !current.some((c) => sameContact(c, old)))];
  }

  /** Whether the creator's bio or profile link holds an email. */
  hasEmail(handle: string, platform: Platform = "tiktok"): boolean {
    return this.#list(contactKey(handle, platform)).some((c) => onProfile(c) && isEmail(c));
  }

  count(): number {
    return Object.values(this.snapshot()).reduce((n, list) => n + list.length, 0);
  }

  snapshot(): Record<string, StoredContact[]> {
    const keys = new Set([...this.#byCreator.keys(), ...this.#earlier.keys()]);
    return Object.fromEntries([...keys].map((k) => [k, this.#list(k)]));
  }
}
