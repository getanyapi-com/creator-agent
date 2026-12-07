import type { Excluded } from "./finish/applyChecks.ts";
import type { SentenceLabel } from "./display/types.ts";
import type { Check } from "./finish/checks.ts";
import type { AnswerSection } from "./finish/sections.ts";
import type { MediaKind, Platform } from "./platform.ts";

/** The answer object a run returns. Every figure in it is computed by the code from evidence rows. */
export type CriterionState = "supported" | "contradicted" | "unknown";

export interface Criterion {
  criterion: string;
  state: CriterionState;
  evidenceId: string | null;
  /** Set when the code decided the state itself from one of the answer's declared checks. */
  check: Check | null;
}

export interface AnswerVideo {
  id: string;
  /** Set on every run since Instagram; absent on runs saved before, which are TikTok's. */
  platform?: Platform;
  /** "photo" for a TikTok photo slideshow; absent for a video. */
  kind?: MediaKind;
  url: string;
  creator: string;
  views: number | null;
  likes: number | null;
  postedUtc: number | null;
  daysAgo: number | null;
  videoRegion: string | null;
  paidLabel: boolean | null;
  note: string | null;
  /** The cover image link from TikTok's CDN; it expires within hours. Never sent to a model. */
  image?: string;
}

export interface AnswerCreator {
  handle: string;
  /** Set on every run since Instagram; absent on runs saved before, which are TikTok's. */
  platform?: Platform;
  profileUrl: string;
  /** The profile picture link from TikTok's CDN; it expires within hours. Never sent to a model. */
  avatarUrl?: string;
  followers: number | null;
  /** Where the creator's account says they are based, a two-letter code; null when not known. Absent on runs saved before 2026-12-05. */
  homeCountry?: string | null;
  usualViews: number | null;
  postsSampled: number;
  bestRecentVideoId: string | null;
  bestRecentViews: number | null;
  proofVsUsualRatio: number | null;
  postsPerWeek: number | null;
  paidLabelShare: number | null;
  hasPublicEmail: boolean;
  proofVideo: AnswerVideo;
  criteria: Criterion[];
}

/** A close creator: on the question's topic and outside exactly one of its limits (2026-11-22). */
export interface AnswerClose extends AnswerCreator {
  /** The limit missed and the measured value against it, written by the code. */
  missed: string;
}

export interface AnswerPattern {
  pattern: string;
  videoIds: string[];
}

export interface DroppedClaim {
  claim: string;
  reason: string;
}

export type Tier = { kind: "free" } | { kind: "wallet"; budgetUsd: number };

/** A creator the agent looked for and could not find, on the network it looked on. */
export interface NotFoundCreator {
  handle: string;
  platform: Platform;
}

export interface Answer {
  question: string;
  tier: Tier["kind"];
  directAnswer: string;
  /** The checks applied by the code to every creator, declared once for the answer. */
  checks: Check[];
  /** Those checks in plain words with their figures, and what they left out; written by the code. */
  criteriaLine: string | null;
  excluded: Excluded;
  creators: AnswerCreator[];
  /** Shown after the sections when the answer has fewer creators than asked; absent on runs saved before. */
  close?: AnswerClose[];
  videos: AnswerVideo[];
  patterns: AnswerPattern[];
  /** The answer in reading order: the best fit, groups that share a reason, patterns (round 4, E1). */
  sections: AnswerSection[];
  assumptions: string[];
  limitsNote: string;
  /** Handles the agent looked for and could not find, listed by the code. */
  notFound: string[];
  /** The same, each with its network; absent on runs saved before Instagram, whose `notFound` are TikTok's. */
  notFoundByPlatform?: NotFoundCreator[];
  budgetNote: string | null;
  /** model: the agent's answer; forced: the code's, when the agent did not finish; unconfirmed: nothing the agent wrote could be confirmed (round 4, F5). */
  finishedBy: "model" | "forced" | "unconfirmed";
  droppedClaims: DroppedClaim[];
  /** Each sentence of the direct answer, video notes and assumptions, by what kind of statement it is. */
  sentenceLabels: Record<string, SentenceLabel>;
  /** Sentences of the direct answer the code wrote after the closing check cut the answer (round 5); absent on runs saved before. */
  codeSentences?: string[];
  /** Next questions the agent suggests, each free of contacts and unseen handles; empty on a forced or unconfirmed answer, absent on runs saved before. */
  followUps?: string[];
}
