import { creatorKey, parseCreatorKey } from "../platform.ts";
import { parseCreatorRef } from "./evidenceRef.ts";

/**
 * The answer in ordered sections (round 4, E1): the single best fit first, then groups of creators
 * that share a reason, and patterns whose members are videos. The model writes them in `finish`; the
 * code checks their members against the final answer and fixes what it can rather than failing it.
 */

export const SECTION_KINDS = ["best", "group", "pattern"] as const;
export type SectionKind = (typeof SECTION_KINDS)[number];

/** One section as the model wrote it, members by evidence id: @handle for a creator, a video id for a pattern. */
export interface FinishSection {
  kind: SectionKind;
  heading: string;
  reason: string;
  members: string[];
}

/** One section of the final answer: creators by handle for best and group, videos by id for a pattern. */
export interface AnswerSection {
  kind: SectionKind;
  heading: string;
  /** One or two sentences, or null when the code added the section or its reason did not hold. */
  reason: string | null;
  handles: string[];
  /** The same creators by `creatorKey`, so one handle on both networks is two creators; absent on runs saved before Instagram (TikTok's). */
  keys?: string[];
  videoIds: string[];
}

/**
 * Headings the code writes when it builds or repairs a creator section, or when the model's heading did
 * not hold. A pattern section has none: without a heading of its own it is shown untitled, never under
 * a placeholder word (2026-12-05).
 */
export const CODE_HEADINGS: Record<Exclude<SectionKind, "pattern">, string> = { best: "Best fit", group: "Also fit" };

type Raw = Record<string, unknown>;

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Reads the sections a finish declares; an entry that is not a section is ignored. */
export function parseSections(raw: unknown): FinishSection[] {
  const items = Array.isArray(raw) ? raw.filter((r): r is Raw => typeof r === "object" && r !== null) : [];
  return items.flatMap((r) => {
    const kind = SECTION_KINDS.find((k) => k === r.kind);
    const members = Array.isArray(r.members) ? r.members.map(text).filter(Boolean) : [];
    return kind ? [{ kind, heading: text(r.heading), reason: text(r.reason), members }] : [];
  });
}

/** What the final answer holds that a section may name: its creators in order (`creatorKey`), and its videos. */
export interface SectionScope {
  creators: string[];
  videoIds: Set<string>;
  bestFit?: string | null;
}

/**
 * The answer's creator a member names: `tt:@handle` or `ig:@handle` on that network, a bare `@handle` (or
 * handle) when exactly one creator of the answer has it; null otherwise.
 */
export function memberKey(member: string, creators: string[]): string | null {
  const network = /^(?:tt|ig):/i.test(member);
  const named = parseCreatorRef(network ? member : `@${member.replace(/^@/, "")}`, "tiktok");
  if (!named) return null;
  const key = creatorKey(named.platform, named.handle);
  if (network) return creators.includes(key) ? key : null;
  const same = creators.filter((k) => parseCreatorKey(k).handle === named.handle);
  return same.length === 1 ? (same[0] ?? null) : null;
}

const section = (kind: SectionKind, heading: string, reason: string | null, keys: string[]): AnswerSection => ({
  kind,
  heading,
  reason,
  handles: keys.map((k) => parseCreatorKey(k).handle),
  keys,
  videoIds: [],
});

/**
 * The sections of the final answer. A member that is not in the answer is dropped, and a creator
 * already placed is not placed again. Exactly one `best` section with one creator when the answer has
 * creators: a later best becomes a group, the creators after the first in it move to a group without a
 * reason, and with no best at all the first creator placed (or the answer's first) becomes the best,
 * without a reason. Creators no section names close the list as one group without a reason. A
 * section left with no member is dropped. A checked pick overrides the draft's ordering, and an
 * explicit null leaves the candidates visible without naming a best fit.
 */
export function settleSections(written: FinishSection[], scope: SectionScope): AnswerSection[] {
  const placed = new Set<string>();
  const out: AnswerSection[] = [];
  for (const s of written) {
    if (s.kind === "pattern") {
      const videoIds = [...new Set(s.members.filter((id) => scope.videoIds.has(id)))];
      out.push({ kind: "pattern", heading: s.heading, reason: s.reason || null, handles: [], keys: [], videoIds });
      continue;
    }
    const keys = [...new Set(s.members.map((m) => memberKey(m, scope.creators)))].filter((k): k is string => k !== null && !placed.has(k));
    keys.forEach((k) => placed.add(k));
    out.push(section(s.kind, s.heading || CODE_HEADINGS[s.kind], s.reason || null, keys));
  }
  const rest = scope.creators.filter((k) => !placed.has(k));
  if (rest.length) out.push(section("group", CODE_HEADINGS.group, null, rest));
  const filled = out.filter((s) => s.handles.length > 0 || s.videoIds.length > 0);
  if (scope.bestFit === undefined) return oneBest(filled);
  return applyBestFit(filled, scope.bestFit);
}

/** Promote the checked pick without moving reasons between unrelated creators. */
function applyBestFit(sections: AnswerSection[], key: string | null): AnswerSection[] {
  const chosen = key === null ? undefined : sections.find((s) => s.keys?.includes(key));
  const out: AnswerSection[] = chosen && key !== null
    ? [section("best", chosen.kind === "best" ? chosen.heading : CODE_HEADINGS.best, chosen.keys?.length === 1 ? chosen.reason : null, [key])]
    : [];
  for (const s of sections) {
    if (s.kind === "pattern") {
      out.push(s);
      continue;
    }
    const rest = (s.keys ?? []).filter((k) => k !== key);
    if (rest.length === 0) continue;
    const neutral = s.kind === "best" || (key === null && s.heading === CODE_HEADINGS.group);
    out.push(section("group", neutral ? "Other creators found" : s.heading, s.kind === "best" ? null : s.reason, rest));
  }
  return out;
}

/** Exactly one best section holding one creator, first among the creator sections, when there are creators. */
function oneBest(sections: AnswerSection[]): AnswerSection[] {
  const creatorSections = sections.filter((s) => s.kind !== "pattern");
  if (creatorSections.length === 0) return sections;
  const best = creatorSections.find((s) => s.kind === "best");
  const chosen = best ?? creatorSections[0];
  const first = chosen?.keys?.[0];
  if (!chosen || first === undefined) return sections;
  const out: AnswerSection[] = [section("best", best ? chosen.heading : CODE_HEADINGS.best, best ? chosen.reason : null, [first])];
  for (const s of sections) {
    if (s !== chosen) {
      out.push(s.kind === "best" ? { ...s, kind: "group" } : s);
      continue;
    }
    const others = (s.keys ?? []).slice(1);
    if (others.length) out.push(section("group", best ? CODE_HEADINGS.group : s.heading, best ? null : s.reason, others));
  }
  return out;
}
