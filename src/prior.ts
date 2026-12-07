import type { MemoryContactStore, StoredContact } from "./contactStore.ts";
import type { DisplayCreator, DisplayRun } from "./display/types.ts";
import type { EvidenceSnapshot, EvidenceStore, MemoryEvidenceStore } from "./evidence.ts";
import { checkLabel, type Check } from "./finish/checks.ts";
import { creatorRef } from "./finish/evidenceRef.ts";
import type { Intake } from "./intake/intake.ts";
import { creatorKey, type MediaKind, type Platform } from "./platform.ts";
import type { ToolContext } from "./tools/context.ts";
import type { SavedCursors } from "./trace.ts";

/**
 * One earlier turn of a thread as a follow-up sees it, built only from that turn's display object (every free-text
 * string already through the contact gate) and its intake, never from the private record's raw answer.
 */
export interface PriorCreator {
  handle: string;
  platform: Platform;
  followers: number | null;
  homeCountry: string | null;
  usualViews: number | null;
  proofVideoId: string;
  proofViews: number | null;
  proofKind?: MediaKind;
}

/** A close creator the earlier turn showed, with the one limit it missed as the display wrote it. */
export interface PriorCloseCreator extends PriorCreator {
  missed: string;
}

export interface PriorSummary {
  question: string;
  /** Already contact-gated display answer text, NEVER raw private answer.directAnswer. */
  answerText: string;
  creators: PriorCreator[];
  close: PriorCloseCreator[];
  patterns: { text: string; videoIds: string[] }[];
  checks: Check[];
  platforms: Platform[];
}

/** What a follow-up turn starts from: the thread's earlier turns, oldest first, and the evidence, contacts and cursors they left. */
export interface PriorContext {
  turns: PriorSummary[];
  evidence: EvidenceSnapshot;
  contacts: Record<string, StoredContact[]>;
  cursors?: SavedCursors;
}

/** The latest turns the recap gives in full (the follow-up plan, Phase 1); older ones are a question and an answer each. */
const FULL_TURNS = 5;

function priorCreator(c: DisplayCreator): PriorCreator {
  return {
    handle: c.handle,
    platform: c.platform ?? "tiktok",
    followers: c.followers,
    homeCountry: c.homeCountry ?? null,
    usualViews: c.usualViews,
    proofVideoId: c.proofVideo.id,
    proofViews: c.proofVideo.views,
    ...(c.proofVideo.kind ? { proofKind: c.proofVideo.kind } : {}),
  };
}

/** An earlier turn's summary from its gated display object and its intake. */
export function priorSummaryFrom(display: DisplayRun, intake: Intake): PriorSummary {
  return {
    question: display.question,
    answerText: display.answer.map((s) => s.text).join(" "),
    creators: display.creators.map(priorCreator),
    close: (display.close ?? []).map((c) => ({ ...priorCreator(c), missed: c.missed })),
    patterns: display.patterns.map((p) => ({ text: p.text, videoIds: p.videoIds })),
    checks: intake.checks,
    platforms: intake.platforms,
  };
}

/** Loads the earlier turns' evidence and contacts into a follow-up's fresh stores. */
export function hydratePrior(store: MemoryEvidenceStore, contacts: MemoryContactStore, prior: PriorContext): void {
  store.hydrate(prior.evidence);
  contacts.hydrate(prior.contacts);
}

/** The evidence ids already loaded for one shown creator: their profile, and each of their videos' transcript, watch and comments. */
function loadedFor(store: EvidenceStore, handle: string, platform: Platform): string[] {
  const profile = store.getCreator(handle, platform) ? [creatorRef(platform, handle)] : [];
  const read = store.videosBy(handle, platform).flatMap((v) => [
    ...(store.getTranscript(v.id) ? [`t:${v.id}`] : []),
    ...(store.getWatch(v.id) ? [`w:${v.id}`] : []),
    ...(store.getComments(v.id) ? [`c:${v.id}`] : []),
  ]);
  return [...profile, ...read];
}

function creatorRecap(c: PriorCreator): Record<string, unknown> {
  return {
    creator: creatorRef(c.platform, c.handle),
    followers: c.followers,
    home_country: c.homeCountry,
    usual_views: c.usualViews,
    proof_video: c.proofVideoId,
    proof_views: c.proofViews,
    ...(c.proofKind === "photo" ? { proof_kind: "photo slideshow" } : {}),
  };
}

function fullTurn(t: PriorSummary): Record<string, unknown> {
  return {
    question: t.question,
    answer: t.answerText,
    creators: t.creators.map(creatorRecap),
    ...(t.close.length > 0 ? { close_matches: t.close.map((c) => ({ ...creatorRecap(c), missed: c.missed })) } : {}),
    patterns: t.patterns.map((p) => ({ pattern: p.text, video_ids: p.videoIds })),
    limits: t.checks.map(checkLabel),
    networks: t.platforms,
  };
}

/**
 * The thread's earlier turns as one JSON value for the agent's prompt: the latest `FULL_TURNS` in full, older ones
 * as their question and answer, and the evidence ids already loaded for every creator they showed, close matches included. It holds no
 * contact. Every "<" is written as <, so no text from an earlier turn can close or open a tag around it.
 */
export function formatPriorContext(turns: readonly PriorSummary[], store: EvidenceStore): string {
  const cut = Math.max(0, turns.length - FULL_TURNS);
  const shown = new Map(turns.flatMap((t) => [...t.creators, ...t.close]).map((c) => [creatorKey(c.platform, c.handle), c]));
  const recap = {
    turns: [...turns.slice(0, cut).map((t) => ({ question: t.question, answer: t.answerText })), ...turns.slice(cut).map(fullTurn)],
    evidence_loaded: [...shown.values()].map((c) => ({ creator: creatorRef(c.platform, c.handle), ids: loadedFor(store, c.handle, c.platform) })).filter((c) => c.ids.length > 0),
  };
  return JSON.stringify(recap).replace(/</g, "\\u003c");
}

const strings = (cursors: Map<string, string | null>): Record<string, string> =>
  Object.fromEntries([...cursors].filter((e): e is [string, string] => typeof e[1] === "string"));

/** The run's next-page cursors, so a follow-up's same search pages on; a search with no more pages is not kept. */
export function saveCursors(ctx: ToolContext): SavedCursors {
  return { search: strings(ctx.searchCursors), account: strings(ctx.accountCursors), hashtag: strings(ctx.hashtagCursors), photo: strings(ctx.photoCursors) };
}

/** Loads an earlier turn's cursors into a follow-up's maps; the videos shown to the model stay this run's own. */
export function restoreCursors(ctx: ToolContext, saved: SavedCursors | undefined): void {
  const load = (into: Map<string, string | null>, from: Record<string, string> = {}): void => Object.entries(from).forEach(([k, v]) => void into.set(k, v));
  load(ctx.searchCursors, saved?.search);
  load(ctx.accountCursors, saved?.account);
  load(ctx.hashtagCursors, saved?.hashtag);
  load(ctx.photoCursors, saved?.photo);
}
