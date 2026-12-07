import type { Answer, DroppedClaim, NotFoundCreator, Tier } from "./answer.ts";
import type { AnyApiClient, ClientOptions, DataClient } from "./anyapi.ts";
import { Allowance, Budget } from "./budget.ts";
import { closingHoldUsd } from "./closing.ts";
import { limiter } from "./concurrency.ts";
import { MemoryContactStore } from "./contactStore.ts";
import type { DisplayStep, ProgressEvent } from "./display/types.ts";
import { QUESTION_STRIP } from "./display/clean.ts";
import { runGate } from "./display/gate.ts";
import { gateStep, unconfirmedStep } from "./display/steps.ts";
import { MemoryEvidenceStore } from "./evidence.ts";
import { evidenceIndex } from "./evidenceIndex.ts";
import { endpointPlatform, type Endpoint } from "./endpoints.ts";
import { budgetEndedSearch, budgetNote, cheapestCallUsd } from "./finish/budgetNote.ts";
import { isEmptyAnswer, nothingConfirmed } from "./finish/empty.ts";
import type { FinishArgs } from "./finish/parse.ts";
import { renderAnswer } from "./finish/render.ts";
import { NO_INTAKE, type Intake } from "./intake/intake.ts";
import { detectQuestionPlatforms } from "./intake/platforms.ts";
import { withQuestionChecks } from "./intake/merge.ts";
import { FREE_IG_BUDGET_USD, TOOL_PARALLELISM } from "./limits.ts";
import { validateFinish, type Validation } from "./finish/validate.ts";
import type { ChatModel } from "./llm.ts";
import type { ModelPrices } from "./modelCost.ts";
import { cleanUserText } from "./modelText.ts";
import { parseCreatorKey, PLATFORMS, type Platform } from "./platform.ts";
import { hydratePrior, restoreCursors, saveCursors, type PriorContext } from "./prior.ts";
import type { ToolContext, VideoModels, VideoSlot } from "./tools/context.ts";
import { searchLeftOutByRegion } from "./tools/searchVideos.ts";
import type { ClosingCall, RunOutput, TraceTurn } from "./trace.ts";

/** The free tier's limit per question, data and model cost together (spec, Tiers). */
export const FREE_BUDGET_USD = 0.1;

/** What the question becomes when it cannot be read; the run then ends in a forced finish (round 4, B4). */
export const UNREADABLE_QUESTION = "(the question could not be read)";

/** The services a run uses; tests pass fakes, the bench passes live clients. */
export interface Services {
  /** The run's data client on its budget; `options` carries a free run's Instagram allowance. */
  anyapi: (budget: Budget, options?: ClientOptions) => AnyApiClient;
  llm: ChatModel;
  agentModels: string[];
  videoModels: VideoModels;
  /** Where video inspections wait for room across the instance; absent, each runs at once. */
  videoSlot?: VideoSlot;
  /** The model that reads each content claim and each sentence of the answer beside the evidence. */
  verifierModel: string;
  /** The model that scans the display object's free text for a way to contact a person. */
  contactScanModel: string;
  /** List prices of every model above, so each model call is bounded before it runs. */
  modelPrices: ModelPrices;
  clockMs: () => number;
}

export type ProgressListener = (event: ProgressEvent) => void;

export interface Session {
  /** The question as the user asked it, with any contact detail already replaced by [removed]. */
  question: string;
  /** False when the question could not be read; the run then ends in a forced finish. */
  readable: boolean;
  tier: Tier;
  ctx: ToolContext;
  trace: TraceTurn[];
  startedMs: number;
  services: Services;
  onProgress: ProgressListener | null;
  /** The verifier's calls, once they have run. */
  verify: ClosingCall | null;
  /** The question's checks as the intake step read them (round 4, F1). */
  intake: Intake;
  /**
   * The networks the question names, read from it as asked, before any contact detail is removed from it. Only this
   * choice is kept from the words as asked.
   */
  namedPlatforms: Platform[] | null;
  /** Creators (`creatorKey`) whose profile a finish's lookup fetched, so a follower limit it shows broken is sent back. */
  lookedUp: Set<string>;
  /** The thread's earlier turns when this question follows them; null on a thread's first question. */
  prior: PriorContext | null;
}

export function budgetFor(tier: Tier): number {
  return tier.kind === "free" ? FREE_BUDGET_USD : tier.budgetUsd;
}

function readQuestion(raw: string): { question: string; readable: boolean } {
  try {
    return { question: cleanUserText(raw, undefined, QUESTION_STRIP).value, readable: true };
  } catch {
    return { question: UNREADABLE_QUESTION, readable: false };
  }
}

/** The closing calls' hold; when a closing model has no list price, everything is held, so no agent call runs. */
function closingHold(services: Services): number {
  try {
    return closingHoldUsd(services.modelPrices, services.verifierModel, services.contactScanModel);
  } catch {
    return Infinity;
  }
}

/**
 * The question's data client with at most `TOOL_PARALLELISM` calls in flight, however many tools run
 * at once and however many calls each makes (a search reads profiles in parallel, round 4, D2). A call to a
 * network the question does not research (`allowed`, read at each call) is refused before anything runs, and
 * its endpoints are reported unavailable, whatever tool or lookup asks.
 */
function limitedClient(client: AnyApiClient, allowed: () => ReadonlySet<Platform>): DataClient {
  const run = limiter(TOOL_PARALLELISM);
  return {
    calls: client.calls,
    available: (endpoint) => allowed().has(endpointPlatform(endpoint)) && client.available(endpoint),
    allowanceLeft: (platform) => client.allowanceLeft(platform),
    run: (endpoint, input, spender, options) => {
      const platform = endpointPlatform(endpoint);
      if (!allowed().has(platform)) return Promise.resolve({ ok: false, refused: false, error: `${platform} is not part of this question` });
      return run(() => client.run(endpoint, input, spender, options));
    },
  };
}

/** A free run's Instagram share of its money (Kevin, 2026-12-06); a wallet run's networks share its budget freely. */
function clientOptions(tier: Tier): ClientOptions {
  return tier.kind === "free" ? { allowances: { instagram: new Allowance(FREE_IG_BUDGET_USD) } } : {};
}

/**
 * Opens a run: the question is cleaned here, before it is sent to a model or stored, and the closing calls' money is
 * held. A follow-up (`prior`) starts with its thread's evidence, contacts and search cursors loaded; what this run
 * looked for, touched and showed the model starts empty.
 */
export function openSession(rawQuestion: string, tier: Tier, services: Services, onProgress: ProgressListener | null = null, prior: PriorContext | null = null): Session {
  const budget = new Budget(budgetFor(tier));
  budget.holdForClosing(closingHold(services));
  const startedMs = services.clockMs();
  const client = services.anyapi(budget, clientOptions(tier));
  const store = new MemoryEvidenceStore();
  const contacts = new MemoryContactStore();
  if (prior) hydratePrior(store, contacts, prior);
  const session: Session = {
    ...readQuestion(rawQuestion),
    tier,
    trace: [],
    startedMs,
    services,
    onProgress,
    verify: null,
    intake: NO_INTAKE,
    namedPlatforms: detectQuestionPlatforms(rawQuestion),
    lookedUp: new Set(),
    prior,
    ctx: {
      anyapi: limitedClient(client, () => session.ctx.allowedPlatforms),
      llm: services.llm,
      budget,
      spend: budget,
      store,
      contacts,
      nowSec: Math.floor(startedMs / 1000),
      videoModels: services.videoModels,
      videoSlot: services.videoSlot ?? ((work) => work()),
      modelPrices: services.modelPrices,
      profileAttempts: new Map(),
      countryAttempts: new Map(),
      lookedFor: new Set(),
      touchedCreators: new Set(),
      searchCursors: new Map(),
      accountCursors: new Map(),
      hashtagCursors: new Map(),
      photoCursors: new Map(),
      shownVideos: new Set(),
      questionChecks: null,
      allowedPlatforms: new Set(PLATFORMS),
      videoUrls: new Map(),
      slideUrls: new Map(),
    },
  };
  restoreCursors(session.ctx, prior?.cursors);
  return session;
}

/** Milliseconds since the run began, by the services' clock. */
export function sinceStart(session: Session): number {
  return session.services.clockMs() - session.startedMs;
}

/** Reports one step to the caller of `runAgent`, with the money spent so far. */
export function emit(session: Session, step: DisplayStep): void {
  const { budget } = session.ctx;
  session.onProgress?.({ step, spentUsd: budget.spentUsd, limitUsd: budget.limitUsd, elapsedMs: sinceStart(session) });
}

export function budgetStatus(session: Session, turnsLeft: number): Record<string, number> {
  const b = session.ctx.budget;
  return {
    spent_usd: Number(b.spentUsd.toFixed(4)),
    left_usd: Number(Math.max(0, b.spendableUsd).toFixed(4)),
    turns_left: turnsLeft,
  };
}

/** Creators the agent asked to inspect and never got a profile for, each on its network. */
export function notFound(session: Session): NotFoundCreator[] {
  const { lookedFor, store } = session.ctx;
  return [...lookedFor]
    .sort()
    .map(parseCreatorKey)
    .filter((c) => !store.getCreator(c.handle, c.platform));
}

/** The handles not found, as text rules and saved runs name them: a handle found on its other network is not one. */
function notFoundHandles(session: Session): string[] {
  const { store } = session.ctx;
  return [...new Set(notFound(session).map((c) => c.handle))].filter((h) => !PLATFORMS.some((p) => store.getCreator(h, p)));
}

/** Sets the question's checks and networks for the run; the tools and every finish apply them from now on (round 4, F1). */
export function fixQuestionChecks(session: Session, intake: Intake): void {
  session.intake = intake;
  session.ctx.questionChecks = intake.status === "read" ? intake.checks : null;
  session.ctx.allowedPlatforms = new Set(intake.platforms);
}

/**
 * Whether the money, not the evidence, ended the research: the question's budget, or, on a run whose every
 * network has an allowance of its own (a free Instagram-only run), each allowance refusing a call or holding
 * less than that network's cheapest one. An allowance spent while another network goes on ends nothing.
 */
export function researchEnded(session: Session): boolean {
  const { anyapi, allowedPlatforms, budget } = session.ctx;
  const refused = new Set(session.trace.flatMap((t) => t.toolCalls.map((c) => c.result.platform_refused)));
  const spent = [...allowedPlatforms].every((p) => {
    const left = anyapi.allowanceLeft(p);
    return left !== null && (refused.has(p) || left < cheapestCallUsd(p));
  });
  return budgetEndedSearch(budget, spent);
}

/** A finish with the question's checks in force: it cannot omit, loosen or change them; its other checks are assumptions. */
export function withFixedChecks(session: Session, args: FinishArgs): FinishArgs {
  const fixed = session.ctx.questionChecks;
  return { ...args, checks: withQuestionChecks(fixed, args.checks), checksReadBy: fixed ? "code" : "agent" };
}

/** Checks a finish against the evidence, with the question's checks in force. */
export function checkFinish(session: Session, args: FinishArgs): Validation {
  return validateFinish(session.ctx.store, withFixedChecks(session, args), { nowSec: session.ctx.nowSec, notFound: notFoundHandles(session), wanted: session.intake.wanted, lookedUp: session.lookedUp });
}

/** The calls the budget note counts as searches. */
const SEARCH_ENDPOINTS: ReadonlySet<Endpoint> = new Set<Endpoint>(["tiktok.search_keyword", "tiktok.search_users", "instagram.reels_search", "tiktok.hashtag_videos", "instagram.hashtag_top_posts", "tiktok.search_photos"]);

function searchStats(session: Session): { searches: number; creatorsChecked: number } {
  const calls = session.ctx.anyapi.calls;
  return {
    searches: calls.filter((c) => SEARCH_ENDPOINTS.has(c.endpoint)).length,
    creatorsChecked: session.ctx.touchedCreators.size,
  };
}

/** Builds the private record from a finish, then has the contact gate rule on what the display object will show. */
export async function closeSession(session: Session, args: FinishArgs, finishedBy: Answer["finishedBy"], dropped: DroppedClaim[]): Promise<RunOutput> {
  const { budget, store, contacts, anyapi, nowSec } = session.ctx;
  const answer = renderAnswer({
    question: session.question,
    tier: session.tier,
    args,
    store,
    contacts,
    nowSec,
    budgetNote: budgetNote(session.tier, budget, searchStats(session), researchEnded(session)),
    notFound: notFound(session),
    finishedBy,
    dropped,
    regionLeftOut: searchLeftOutByRegion(session.trace),
  });
  const record: RunOutput = {
    answer,
    evidence: store.snapshot(),
    trace: session.trace,
    evidenceIndex: evidenceIndex(session.trace),
    costs: { limitUsd: budget.limitUsd, dataUsd: 0, modelUsd: 0, totalUsd: 0, houseUsd: 0, dataCalls: 0, refusedCalls: 0 },
    calls: anyapi.calls,
    wallMs: 0,
    nowSec,
    modelTurns: session.trace.filter((t) => t.model !== null).length,
    contactsFound: contacts.count(),
    contacts: contacts.snapshot(),
    verify: session.verify,
    intake: session.intake,
    gate: { path: "patterns", reason: null, removed: [], call: null },
    cursors: saveCursors(session.ctx),
  };
  const startedMs = sinceStart(session);
  record.gate = await runGate({ llm: session.ctx.llm, budget, prices: session.services.modelPrices, model: session.services.contactScanModel }, record, startedMs);
  if (record.gate.call) emit(session, gateStep(record.gate.call));
  record.costs = {
    limitUsd: budget.limitUsd,
    dataUsd: budget.dataUsd,
    modelUsd: budget.modelUsd,
    totalUsd: budget.spentUsd,
    houseUsd: budget.houseUsd,
    dataCalls: anyapi.calls.length,
    refusedCalls: budget.refusedCalls,
  };
  record.wallMs = sinceStart(session);
  if (isEmptyAnswer(record.answer)) {
    record.answer = nothingConfirmed(record.answer, record.costs);
    emit(session, unconfirmedStep(record.wallMs));
  }
  return record;
}
