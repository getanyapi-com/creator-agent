import type { DataClient, RunResult } from "../anyapi.ts";
import type { Budget, Spender } from "../budget.ts";
import type { ContactStore } from "../contactStore.ts";
import type { EvidenceStore } from "../evidence.ts";
import type { Check } from "../finish/checks.ts";
import type { ChatModel } from "../llm.ts";
import type { ModelPrices } from "../modelCost.ts";
import type { Platform } from "../platform.ts";

/** The two video models: Gemini watches a downscaled copy first (`image_url`); Muse the same copy (`video_url`) when Gemini fails. */
export interface VideoModels {
  primary: string;
  fallback: string;
}

/** Runs one video inspection's file work when the instance has room for it; the instance decides how many at once. */
export type VideoSlot = <R>(work: () => Promise<R>) => Promise<R>;

/** Everything a tool needs for one question. */
export interface ToolContext {
  anyapi: DataClient;
  llm: ChatModel;
  /** The question's budget, for reading what is left. */
  budget: Budget;
  /** What model calls inside a tool reserve and settle through, so each call's cost is known. */
  spend: Spender;
  store: EvidenceStore;
  contacts: ContactStore;
  nowSec: number;
  videoModels: VideoModels;
  /** Holds a video's file from its download until the watch ends (`inspect_video`). */
  videoSlot: VideoSlot;
  /** List prices of every model a run may call, so each call is bounded before it runs. */
  modelPrices: ModelPrices;
  /** Every profile attempt this run and how it ended, by `creatorKey`, so a finish never asks for one twice. */
  profileAttempts: Map<string, ProfileAttempt>;
  /** Every home-country attempt this run and how it ended, by `creatorKey`, so a creator's country is asked for once. */
  countryAttempts: Map<string, CountryAttempt>;
  /** Creators `inspect_creator` was asked for, by `creatorKey`, so the code can list those it could not find. */
  lookedFor: Set<string>;
  /**
   * Creators whose profile this run read or reused (an inspection or a finish's lookup), by `creatorKey`; on a
   * follow-up turn the store also holds earlier turns' creators, which this run never touched.
   */
  touchedCreators: Set<string>;
  /** Next-page cursors per search, so asking the same search again pages on. */
  searchCursors: Map<string, string | null>;
  /** Next-page cursors per account search, apart from the video searches'. */
  accountCursors: Map<string, string | null>;
  /** Next-page cursors per hashtag listing, by `<platform>|<hashtag>`. */
  hashtagCursors: Map<string, string | null>;
  /** Next-page cursors per photo slideshow search, by the lowercased query. */
  photoCursors: Map<string, string | null>;
  /** Video ids already shown to the model, so a search returns only new rows. */
  shownVideos: Set<string>;
  /** The question's checks, fixed for the run by the intake step (round 4, F1); null when it failed. */
  questionChecks: Check[] | null;
  /** The networks this question researches, fixed by the intake step; no call reads any other. */
  allowedPlatforms: ReadonlySet<Platform>;
  /**
   * Each Instagram reel's file link as its last response gave it, by reel id, so watching it needs no other call.
   * It expires within hours: held for this run only, never stored or shown.
   */
  videoUrls: Map<string, string>;
  /**
   * Each TikTok photo slideshow's slide image links, in order, as its last response gave them, by post id. They
   * expire within hours: held for this run only, never stored or shown.
   */
  slideUrls: Map<string, string[]>;
}

export type ToolResult = Record<string, unknown>;

/** How one `tiktok.profile` attempt ended. */
export type ProfileAttempt = "fetched" | "not_found" | "failed" | "refused";

/** How one `tiktok.profile_region` attempt ended: a country stored, none given, or no answer. */
export type CountryAttempt = "found" | "not_found" | "failed" | "refused";

/** A call the budget refused; `refused` lets the step list say so in its own words. */
export function budgetError(error: string): ToolResult {
  return { error: `${error}. Call finish with what you have.`, refused: true };
}

const NAMES: Record<Platform, string> = { tiktok: "TikTok", instagram: "Instagram" };

/**
 * A call a network's own allowance refused (a free run's Instagram share). With another network in the run, the
 * research goes on there and the question's budget is not reported as spent; alone, it is the question's limit.
 */
export function platformBudgetError(platform: Platform, error: string, onlyPlatform: boolean): ToolResult {
  if (onlyPlatform) return { ...budgetError(error), platform_refused: platform };
  const other = platform === "instagram" ? NAMES.tiktok : NAMES.instagram;
  return { error: `${NAMES[platform]}'s free allowance for this question is used up. Continue researching on ${other} or call finish with what you have.`, platform_refused: platform };
}

/** A failed data call as a tool result: a refusal by the budget or a network's allowance, or the error with `extra`. */
export function callError(ctx: ToolContext, res: Extract<RunResult, { ok: false }>, extra: ToolResult = {}): ToolResult {
  if (res.platformRefused) return platformBudgetError(res.platformRefused, res.error, ctx.allowedPlatforms.size === 1);
  return res.refused ? budgetError(res.error) : { ...extra, error: res.error };
}
