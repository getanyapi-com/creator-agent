import type { CriterionState } from "../answer.ts";
import type { SentenceLabel } from "../display/types.ts";
import { PLATFORMS, videoPlatform, type Platform } from "../platform.ts";
import { NONE_EXCLUDED, type Excluded } from "./applyChecks.ts";
import { parseChecks, type Check } from "./checks.ts";
import type { CloseCreator, FinishClose } from "./close.ts";
import { parseSections, type FinishSection } from "./sections.ts";

/** What the model passes to `finish`, normalized so validation never meets a wrong type. */
export interface FinishCriterion {
  criterion: string;
  state: CriterionState;
  evidence_id: string | null;
  /** Set only by the code, on the criteria it decides from a declared check. */
  check: Check | null;
}

export interface FinishCreator {
  handle: string;
  /** As the model named it, else its proof video's network; validation holds the two to agree. */
  platform: Platform;
  proof_video_id: string;
  criteria: FinishCriterion[];
}

export interface FinishArgs {
  answer: string;
  /** Declared once for the answer; the code applies each to every creator. */
  checks: Check[];
  /** code: the question's checks were read by the intake step and fixed; agent: as the agent declared them (round 4, F1). */
  checksReadBy: "code" | "agent";
  /** Why each check the model declared and the code could not read was refused. */
  checkProblems: string[];
  creators: FinishCreator[];
  /** The creators the model names as close: on topic, outside one of the question's limits. */
  closeNamed: FinishClose[];
  /** Filled by validation and narrowed by verification: the close creators the code admits. */
  close: CloseCreator[];
  videos: { video_id: string; note: string }[];
  patterns: { pattern: string; video_ids: string[] }[];
  /** The answer in reading order, written by the model (round 4, E1); the code settles members at render. */
  sections: FinishSection[];
  /** The checked best fit by creatorKey, null when no candidate qualifies, or absent without a verdict. */
  bestFit?: string | null;
  assumptions: string[];
  limits_note: string;
  /** Filled by validation: the creators the question's checks left out. */
  excluded: Excluded;
  /** Filled by the narrative check: each kept sentence of the answer, notes and assumptions, by what kind of statement it is. */
  labels: Record<string, SentenceLabel>;
  /** Sentences of `answer` the code wrote after the closing check (round 5); never model text. */
  codeSentences: string[];
  /** Next questions the agent suggests; validation drops any with a contact detail or a creator not in the evidence. */
  followUps: string[];
}

type Raw = Record<string, unknown>;
const STATES: CriterionState[] = ["supported", "contradicted", "unknown"];

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
}

function list(value: unknown): Raw[] {
  return Array.isArray(value) ? value.filter((v): v is Raw => typeof v === "object" && v !== null) : [];
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.map(text).filter(Boolean) : [];
}

/** The follow-up suggestions the schema asks for: two or three, short; longer ones are dropped, repeats kept once. */
const FOLLOW_UPS = 3;
const FOLLOW_UP_CHARS = 140;

function followUps(value: unknown): string[] {
  const short = strings(value).filter((q) => q.length <= FOLLOW_UP_CHARS);
  const unique = short.filter((q, i) => short.findIndex((o) => o.toLowerCase() === q.toLowerCase()) === i);
  return unique.slice(0, FOLLOW_UPS);
}

/** The prompt writes creators as tt:@handle and ig:@handle; the model copies that into `finish`. */
const PREFIX = /^(tt|ig):/i;

const handleOf = (value: unknown): string => text(value).replace(PREFIX, "").replace(/^@/, "").toLowerCase();

const prefixPlatform = (handle: string): Platform | undefined => {
  const prefix = PREFIX.exec(handle)?.[1]?.toLowerCase();
  return prefix === "ig" ? "instagram" : prefix === "tt" ? "tiktok" : undefined;
};

/** The network named, else the handle's prefix, else the proof video's: "reel:<shortcode>" is Instagram, digits TikTok. */
const platformOf = (raw: Raw): Platform =>
  PLATFORMS.find((p) => p === raw.platform) ?? prefixPlatform(text(raw.handle)) ?? videoPlatform(text(raw.proof_video_id));

function criterion(raw: Raw): FinishCriterion {
  const state = text(raw.state).toLowerCase() as CriterionState;
  return {
    criterion: text(raw.criterion),
    state: STATES.includes(state) ? state : "unknown",
    evidence_id: text(raw.evidence_id) || null,
    check: null,
  };
}

/** A pattern as "Name: what it is" (`patternHeading` reads the name back), unless its text starts with the name already. */
function namedPattern(name: string, pattern: string): string {
  const plain = name.replace(/[:.!?]+/g, " ").replace(/\s+/g, " ").trim();
  return plain && !pattern.toLowerCase().startsWith(plain.toLowerCase()) ? `${plain}: ${pattern}`.trim() : pattern;
}

export function parseFinish(raw: Raw): FinishArgs {
  const { checks, problems } = parseChecks(raw.checks);
  return {
    answer: text(raw.answer),
    checks,
    checksReadBy: "agent",
    checkProblems: problems,
    creators: list(raw.creators).map((c) => ({
      handle: handleOf(c.handle),
      platform: platformOf(c),
      proof_video_id: text(c.proof_video_id),
      criteria: list(c.criteria).map(criterion),
    })),
    closeNamed: list(raw.close).map((c) => ({ handle: handleOf(c.handle), platform: platformOf(c), proof_video_id: text(c.proof_video_id), evidence_id: text(c.evidence_id) || null })),
    close: [],
    videos: list(raw.videos).map((v) => ({ video_id: text(v.video_id), note: text(v.note) })),
    patterns: list(raw.patterns).map((p) => ({ pattern: namedPattern(text(p.name), text(p.pattern)), video_ids: strings(p.video_ids) })),
    sections: parseSections(raw.sections),
    assumptions: strings(raw.assumptions),
    limits_note: text(raw.limits_note),
    excluded: NONE_EXCLUDED,
    labels: {},
    codeSentences: [],
    followUps: followUps(raw.follow_ups),
  };
}

/**
 * A finish with no answer text and no creator, admitted close creator, video or pattern: rejected like any failed
 * finish (round 4, B6). Pass it after validation has filled `close`.
 */
export function isEmptyFinish(args: FinishArgs): boolean {
  return args.answer === "" && args.creators.length === 0 && args.close.length === 0 && args.videos.length === 0 && args.patterns.length === 0;
}
