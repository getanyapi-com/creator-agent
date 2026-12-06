import { CONTACT_PLACEHOLDER, keptLinkRanges, MENTION, stripContacts, type StripOptions } from "../contacts.ts";
import type { GateRecord, RunOutput } from "../trace.ts";

/** Every handle the run holds: creators it read and authors of videos it saw. */
export function runHandles(run: RunOutput): Set<string> {
  return new Set([...run.evidence.creators.map((c) => c.handle), ...run.evidence.videos.map((v) => v.author)]);
}

/** What a free-text string in the display object is: the question, model-written text, a caption, an evidence excerpt, a search query, or code-written text the gate also reads. */
export type TextKind = "question" | "model" | "caption" | "excerpt" | "query" | "code";

/** How a free-text string may appear in the display object; null leaves it out. */
export type Cleaner = (kind: TextKind, raw: string) => string | null;

/** How the user's question is cleaned: reel links stay, and "Instagram pottery" is a topic, not a handle on Instagram. */
export const QUESTION_STRIP: StripOptions = { keepReelLinks: true, bareNetworkHandles: false };

/** The pattern cleaner (A2a): every contact pattern becomes [removed]; links to TikTok and mentions of the run's handles stay. */
export function patternClean(raw: string, handles: ReadonlySet<string> = new Set(), kind?: TextKind): string {
  return stripContacts(raw, "user", handles, kind === "question" ? QUESTION_STRIP : {}).clean;
}

/**
 * The pattern cleaner for one build of the display object: each distinct string is cleaned once
 * (round 4, F3), with the handles the run holds set aside so "@studio.ai" stays a mention (F2).
 * The question is cleaned as a question (see `QUESTION_STRIP`), so the scan reads it as it is shown.
 */
export function onceEach(handles: ReadonlySet<string>): (raw: string, kind?: TextKind) => string {
  const done = new Map<string, string>();
  return (raw, kind) => {
    const key = `${kind === "question" ? "q" : "t"}${raw}`;
    const known = done.get(key);
    if (known !== undefined) return known;
    const clean = patternClean(raw, handles, kind);
    done.set(key, clean);
    return clean;
  };
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const ONLY_PUNCTUATION = /^[\s\p{P}]*$/u;

/**
 * Replaces every span the scan found, wherever it occurs, longest first, except where it is one mention
 * of a handle the run holds with only punctuation or spaces beside it: the scan once named "@handle"
 * (and later "@handle,") of the answer's own creator and the answer read "[removed]" (a2,
 * 2026-12-05). A span carrying anything else, such as an address beside the handle or a second
 * mention ('"@amber"@studio.ai' is an email address), goes whole. In the question, a span inside a link the
 * question may hold (a TikTok profile or video, an Instagram reel, a "reel:<shortcode>" id) stays too: the scan
 * once named the question's own reel link and the question read "Explain [removed]".
 */
function removeSpans(text: string, spans: string[], handles: ReadonlySet<string>, question: boolean): string {
  return [...spans].sort((a, b) => b.length - a.length).reduce((t, span) => {
    const links = question ? keptLinkRanges(t) : [];
    const inLink = (at: number, length: number): boolean => links.some(([start, end]) => start <= at && at + length <= end);
    const mentions = [...t.matchAll(MENTION)].filter((m) => handles.has((m[1] ?? "").toLowerCase())).map((m) => [m.index, m.index + m[0].length] as const);
    const onlyMention = (at: number, length: number): boolean => {
      const inside = mentions.filter(([start, end]) => start < at + length && end > at);
      const rest = inside.reduceRight((s, [start, end]) => s.slice(0, Math.max(0, start - at)) + s.slice(Math.max(0, end - at)), t.slice(at, at + length));
      return inside.length === 1 && ONLY_PUNCTUATION.test(rest);
    };
    return t.replace(new RegExp(escape(span), "gi"), (match: string, at: number) => (onlyMention(at, match.length) || inLink(at, match.length) ? match : CONTACT_PLACEHOLDER));
  }, text);
}

/**
 * The gate as a cleaner (round 4, A2): the pattern cleaner first, then the scan's spans. When the scan
 * did not run or was not used, captions and evidence excerpts are left out and everything else has
 * passed the pattern cleaner only.
 */
export function gateCleaner(gate: GateRecord, handles: ReadonlySet<string>): Cleaner {
  const clean = onceEach(handles);
  return (kind, raw) => {
    const patterned = clean(raw, kind);
    if (gate.path === "patterns") return kind === "caption" || kind === "excerpt" ? null : patterned;
    return removeSpans(patterned, gate.removed, handles, kind === "question");
  };
}
