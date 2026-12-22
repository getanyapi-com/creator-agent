import { askedNames, CONTACT_PLACEHOLDER, keptLinkRanges, knownRanges, stripContacts, type StripOptions } from "../contacts.ts";
import type { GateRecord, RunOutput } from "../trace.ts";

/** What a run may name: creators it read, authors of videos it saw, and the accounts and web addresses its question names. */
export function runNames(question: string, evidence: Pick<RunOutput["evidence"], "creators" | "videos">): Set<string> {
  return new Set([...askedNames(question), ...evidence.creators.map((c) => c.handle), ...evidence.videos.map((v) => v.author)]);
}

/** What a free-text string in the display object is: the question, model-written text, a caption, an evidence excerpt, a search query, or code-written text the gate also reads. */
export type TextKind = "question" | "model" | "caption" | "excerpt" | "query" | "code";

/** How a free-text string may appear in the display object; null leaves it out. */
export type Cleaner = (kind: TextKind, raw: string) => string | null;

/** How the user's question and the run's search queries are cleaned: the accounts, links and web addresses they ask about stay. */
export const QUESTION_STRIP: StripOptions = { keepAsked: true };

/** The model's notation for a creator on one network, "tt:@ann" or "ig:@ann", which the scan reads as a way to reach them. */
const NETWORK_PREFIX = /\b(?:tt|ig):(@[A-Za-z0-9._]{1,30})/gi;

/** The pattern cleaner (A2a): every contact pattern becomes [removed]; links to TikTok and what the run may name (`names`) stay. */
export function patternClean(raw: string, names: ReadonlySet<string> = new Set(), kind?: TextKind): string {
  if (kind === "question" || kind === "query") return stripContacts(raw, "user", names, QUESTION_STRIP).clean;
  const plain = raw.replace(NETWORK_PREFIX, (whole, mention: string) => (knownRanges(mention, names).length > 0 ? mention : whole));
  return stripContacts(plain, "user", names).clean;
}

/**
 * The pattern cleaner for one build of the display object: each distinct string is cleaned once
 * (round 4, F3), with what the run may name set aside so "@studio.ai" stays a mention (F2).
 * The question and a query are cleaned as one (see `QUESTION_STRIP`), so the scan reads them as they are shown.
 */
export function onceEach(names: ReadonlySet<string>): (raw: string, kind?: TextKind) => string {
  const done = new Map<string, string>();
  return (raw, kind) => {
    const key = `${kind === "question" || kind === "query" ? "q" : "t"}${raw}`;
    const known = done.get(key);
    if (known !== undefined) return known;
    const clean = patternClean(raw, names, kind);
    done.set(key, clean);
    return clean;
  };
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** What may stand beside a name in a span and still say nothing more: punctuation, spaces and the two networks these pages are about. */
const BESIDE_A_NAME = /^(?:[\s\p{P}]|\b(?:on|instagram|insta|ig|tiktok|tt)\b)*$/iu;

/**
 * Replaces every span the scan found, wherever it occurs, longest first, except where it is one thing the run may
 * name with nothing more beside it (`BESIDE_A_NAME`): the scan once named "@handle" (and later "@handle,") of the
 * answer's own creator and the answer read "[removed]" (a2, 2026-12-05), and names the account or website a question
 * asks about. A span carrying anything else, such as an address beside the handle or a second
 * mention ('"@amber"@studio.ai' is an email address), goes whole. In the question, a span inside a link the
 * question may hold (a TikTok profile or video, an Instagram reel, a "reel:<shortcode>" id) stays too: the scan
 * once named the question's own reel link and the question read "Explain [removed]".
 */
function removeSpans(text: string, spans: string[], names: ReadonlySet<string>, question: boolean): string {
  return [...spans].sort((a, b) => b.length - a.length).reduce((t, span) => {
    const links = question ? keptLinkRanges(t) : [];
    const inLink = (at: number, length: number): boolean => links.some(([start, end]) => start <= at && at + length <= end);
    const named = knownRanges(t, names);
    const onlyName = (at: number, length: number): boolean => {
      const inside = named.filter(([start, end]) => start < at + length && end > at);
      const rest = inside.reduceRight((s, [start, end]) => s.slice(0, Math.max(0, start - at)) + s.slice(Math.max(0, end - at)), t.slice(at, at + length));
      return inside.length === 1 && BESIDE_A_NAME.test(rest);
    };
    return t.replace(new RegExp(escape(span), "gi"), (match: string, at: number) => (onlyName(at, match.length) || inLink(at, match.length) ? match : CONTACT_PLACEHOLDER));
  }, text);
}

/**
 * The gate as a cleaner (round 4, A2): the pattern cleaner first, then the scan's spans. When the scan
 * did not run or was not used, captions and evidence excerpts are left out and everything else has
 * passed the pattern cleaner only.
 */
export function gateCleaner(gate: GateRecord, names: ReadonlySet<string>): Cleaner {
  const clean = onceEach(names);
  return (kind, raw) => {
    const patterned = clean(raw, kind);
    if (gate.path === "patterns") return kind === "caption" || kind === "excerpt" ? null : patterned;
    return removeSpans(patterned, gate.removed, names, kind === "question");
  };
}
