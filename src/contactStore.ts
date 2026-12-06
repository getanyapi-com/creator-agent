import type { Contact } from "./contacts.ts";
import { normalizeHandle } from "./evidence.ts";

/** Where a contact detail was found: the bio, the profile link, a caption or hashtag, a transcript, or the video itself. */
export type ContactSource = "bio" | "profile_link" | "caption" | "transcript" | "video";

export interface StoredContact extends Contact {
  source: ContactSource;
}

/** Contact details found in TikTok text, kept apart from evidence and never shown to a model. */
export interface ContactStore {
  add(handle: string, contacts: Contact[], source: ContactSource): void;
  hasEmail(handle: string): boolean;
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

export class MemoryContactStore implements ContactStore {
  readonly #byCreator = new Map<string, StoredContact[]>();

  add(handle: string, contacts: Contact[], source: ContactSource): void {
    const key = normalizeHandle(handle);
    this.#byCreator.set(key, [...(this.#byCreator.get(key) ?? []), ...contacts.map((c) => ({ ...c, source }))]);
  }

  /** Whether the creator's bio or profile link holds an email. */
  hasEmail(handle: string): boolean {
    return (this.#byCreator.get(normalizeHandle(handle)) ?? []).some((c) => onProfile(c) && isEmail(c));
  }

  count(): number {
    let n = 0;
    for (const list of this.#byCreator.values()) n += list.length;
    return n;
  }

  snapshot(): Record<string, StoredContact[]> {
    return Object.fromEntries(this.#byCreator);
  }
}
