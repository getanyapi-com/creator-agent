import type { DroppedClaim, Tier } from "./answer.ts";
import { verifyFinish } from "./closing.ts";
import { mapLimit } from "./concurrency.ts";
import { intakeStep, toolStep, turnStep, verifyStep } from "./display/steps.ts";
import { forcedFinish, inspectedCreators } from "./finish/forced.ts";
import { handlesToLookUp, lookUp, type Named } from "./finish/lookUp.ts";
import { isEmptyFinish, parseFinish, type FinishArgs } from "./finish/parse.ts";
import { readQuestionChecks } from "./intake/intake.ts";
import { withQuestionChecks } from "./intake/merge.ts";
import { MODEL_MAX_TOKENS, MODEL_TIMEOUT_MS, TOOL_PARALLELISM } from "./limits.ts";
import type { ChatMessage, ChatRequest } from "./llm.ts";
import { callModel, type ChatResponse } from "./modelCall.ts";
import { bytesBoundUsd, callBoundUsd, modelBoundUsd } from "./modelCost.ts";
import { cleanUserText } from "./modelText.ts";
import { creatorKey, parseCreatorKey } from "./platform.ts";
import { formatPriorContext, type PriorContext } from "./prior.ts";
import { FINISH_ONLY_FROM, lastTurn, MAX_TURNS, NUDGE, progressNote, systemPrompt, userPrompt } from "./prompt.ts";
import { budgetStatus, checkFinish, closeSession, emit, fixQuestionChecks, openSession, researchEnded, sinceStart, type ProgressListener, type Services, type Session } from "./session.ts";
import { canonicalCalls } from "./tools/canonical.ts";
import { runTracedTool } from "./tools/traced.ts";
import { FINISH_TOOL, researchTools } from "./tools/schemas.ts";
import type { RunOutput, TraceToolCall, TraceTurn } from "./trace.ts";

interface FinishState {
  accepted: FinishArgs | null;
  dropped: DroppedClaim[];
  /** True once a finish has been sent back to the model; the next one is accepted with its failed claims removed. */
  rejectedOnce: boolean;
  /**
   * The finish that was rejected, as the model gave it; its passing claims are used if the model cannot
   * finish again or its retry lists fewer creators, checked again on the evidence as it then stands.
   */
  fallback: { parsed: FinishArgs; contactsRemoved: number } | null;
}

const CONTACT_IN_TEXT: DroppedClaim = {
  claim: "text fields",
  reason: "a text field held a contact detail, link or domain; it was replaced with [removed]. Write none.",
};

/** Why a run ended without a finish, in the code's own words; the forced answer quotes one. */
const STOPPED = {
  turns: `no finish within ${MAX_TURNS} turns`,
  model: "the model service did not answer or the budget has no room for another model call",
  failed: "a step of the research failed",
  question: "the question could not be read",
};

/**
 * Runs the research agent on one question and returns the run's private record. `onProgress` hears
 * one event per model turn and per tool call while the run is in flight; `toDisplay` turns the
 * finished record into what a browser may receive. No failure escapes: any ends in a forced finish.
 * `prior`: the thread's earlier turns, when the question follows them.
 */
export async function runAgent(question: string, tier: Tier, services: Services, onProgress?: ProgressListener, prior?: PriorContext): Promise<RunOutput> {
  const session = openSession(question, tier, services, onProgress ?? null, prior ?? null);
  const state: FinishState = { accepted: null, dropped: [], rejectedOnce: false, fallback: null };
  let stopReason = session.readable ? STOPPED.turns : STOPPED.question;
  try {
    if (session.readable) await readIntake(session);
    const { allowedPlatforms, store } = session.ctx;
    const recap = prior?.turns.length ? formatPriorContext(prior.turns, store) : null;
    const messages: ChatMessage[] = [
      { role: "system", content: systemPrompt(session.ctx.nowSec, allowedPlatforms, recap !== null) },
      { role: "user", content: userPrompt(session.question, tier, session.ctx.budget.limitUsd, session.intake, instagramLeft(session), recap) },
    ];
    for (let turn = 1; session.readable && turn <= MAX_TURNS && !state.accepted; turn += 1) {
      const stop = await runTurn(session, messages, turn, state);
      if (stop) {
        stopReason = stop;
        break;
      }
    }
    if (state.accepted) return await closeSession(session, state.accepted, "model", state.dropped);
    if (state.fallback) {
      const earlier = await checkAgain(session, state.fallback, session.trace.at(-1)?.toolCalls ?? []);
      const verified = await verifyAccepted(session, earlier.kept);
      if (session.verify) emit(session, verifyStep(session.verify));
      return await closeSession(session, verified.kept, "model", [...earlier.failures, ...verified.notes]);
    }
  } catch (err) {
    stopReason = STOPPED.failed;
    session.trace.push(failedTurn(session, session.trace.length + 1, cleanUserText(err instanceof Error ? err.message : String(err)).value));
  }
  return closeSession(session, await forced(session, stopReason), "forced", []);
}

/**
 * The code's own finish, its candidates looked up first, as an agent's finish is, so its limits are
 * decided on the same facts. A lookup that throws leaves the candidates as they are: no failure escapes.
 */
async function forced(session: Session, reason: string): Promise<FinishArgs> {
  const { store, nowSec, questionChecks } = session.ctx;
  const candidates = inspectedCreators(store, session.ctx.touchedCreators);
  try {
    const needsCountry = (questionChecks ?? []).some((c) => c.kind === "proof_region");
    await lookUpListed(session, candidates, needsCountry, session.trace.at(-1)?.toolCalls ?? []);
  } catch {
    // The forced finish is the run's last resort; it decides on what the evidence already holds.
  }
  return forcedFinish(store, reason, nowSec, questionChecks, candidates);
}

/** The intake step (round 4, F1): the question's checks, read before the first turn and fixed for the run. */
async function readIntake(session: Session): Promise<void> {
  const { llm, budget } = session.ctx;
  const m = { llm, budget, prices: session.services.modelPrices, model: session.services.verifierModel };
  fixQuestionChecks(session, await readQuestionChecks(m, session.question, sinceStart(session), session.namedPlatforms, session.prior?.turns.at(-1) ?? null));
  if (session.intake.call) emit(session, intakeStep(session.intake));
}

/** The verifier on a finish, on the money held for closing; the caller reports its step after the finish's. */
async function verifyAccepted(session: Session, args: FinishArgs): Promise<{ kept: FinishArgs; notes: DroppedClaim[] }> {
  const { budget, llm, store } = session.ctx;
  budget.setModelReserve(0);
  const v = { llm, budget, prices: session.services.modelPrices, model: session.services.verifierModel };
  const priorQuestions = session.prior?.turns.map((t) => t.question) ?? [];
  const done = await verifyFinish(v, store, args, session.question, session.ctx.nowSec, sinceStart(session), priorQuestions);
  session.verify = done.call;
  return done;
}

/** What is left of a free run's Instagram allowance, when the run researches Instagram and has one; else null. */
function instagramLeft(session: Session): number | null {
  return session.ctx.allowedPlatforms.has("instagram") ? session.ctx.anyapi.allowanceLeft("instagram") : null;
}

/**
 * A finish-only turn offers only finish, required, at low reasoning effort: at full effort the finish
 * call reasoned until it ran out of tokens and wrote nothing (finish_reason length, q03, 2026-11-20).
 */
function requestFor(session: Session, messages: ChatMessage[], finishOnly: boolean): ChatRequest {
  return {
    models: session.services.agentModels,
    messages,
    tools: finishOnly ? [FINISH_TOOL] : researchTools(session.ctx.allowedPlatforms),
    maxTokens: MODEL_MAX_TOKENS,
    timeoutMs: MODEL_TIMEOUT_MS,
    ...(finishOnly ? { reasoningEffort: "low" as const, toolChoice: "required" as const } : {}),
  };
}

/** One model turn and its tools; returns why the run must stop, or null to go on. */
async function runTurn(session: Session, messages: ChatMessage[], turn: number, state: FinishState): Promise<string | null> {
  const finishOnly = turn >= FINISH_ONLY_FROM;
  const terminal = turn === MAX_TURNS;
  const { budget } = session.ctx;
  const { modelPrices: prices, agentModels } = session.services;
  if (finishOnly) messages.push({ role: "user", content: lastTurn(researchEnded(session)) });
  const request = requestFor(session, messages, finishOnly);
  const startedMs = sinceStart(session);
  budget.setModelReserve(0);
  let res: ChatResponse;
  try {
    res = await callModel(session.services.llm, budget, request, (m) => modelBoundUsd(prices, m, request));
  } catch (err) {
    const failed = failedTurn(session, turn, err instanceof Error ? err.message : String(err), startedMs);
    session.trace.push(failed);
    emit(session, turnStep(failed));
    return STOPPED.model;
  }
  const snapshot = session.ctx.store.snapshot();
  const handles = new Set([...snapshot.creators.map((c) => c.handle), ...snapshot.videos.map((v) => v.author)]);
  const { calls, removedIn } = canonicalCalls(res.toolCalls, request.tools ?? [], handles);
  const content = cleanUserText(res.content, handles).value;
  messages.push({ role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) });
  budget.setModelReserve(callBoundUsd(prices, { ...requestFor(session, messages, false), models: agentModels }));
  const record: TraceTurn = { turn, model: res.model, startedMs, ms: res.ms, costUsd: res.chargedUsd, finishReason: res.finishReason, attempts: res.attempts, content, toolCalls: [], note: null };
  session.trace.push(record);
  emit(session, turnStep(record));
  const research = calls.filter((c) => c.function.name !== "finish");
  const finishes = calls.filter((c) => c.function.name === "finish");
  const traced: TraceToolCall[] = await mapLimit(research, TOOL_PARALLELISM, async (call) => {
    const done = await runTracedTool(session.ctx, call.function.name, call.function.arguments, sinceStart(session));
    budget.addModelReserve(bytesBoundUsd(prices, agentModels, Buffer.byteLength(JSON.stringify(done.result))));
    emit(session, toolStep(done, (q) => cleanUserText(q).value, (id) => session.ctx.store.getVideo(id)?.author ?? null));
    return done;
  });
  traced.forEach((c, i) => {
    const result = { ...c.result, budget: budgetStatus(session, MAX_TURNS - turn) };
    messages.push({ role: "tool", tool_call_id: research[i]?.id ?? "", content: JSON.stringify(result) });
  });
  for (const [i, call] of finishes.entries()) {
    const parsed = i === finishes.length - 1 ? parseFinish(JSON.parse(call.function.arguments) as Record<string, unknown>) : null;
    if (parsed) await lookUpFinish(session, parsed, traced);
    const at = sinceStart(session);
    const result = parsed ? await handleFinish(session, parsed, removedIn.get(call.id) ?? 0, terminal, state, traced) : { ignored: "only the last finish counts" };
    const done: TraceToolCall = { name: "finish", args: call.function.arguments, result, startedMs: at, ms: sinceStart(session) - at, costUsd: 0, fetched: [] };
    traced.push(done);
    emit(session, toolStep(done, () => null, () => null));
    if (state.accepted && session.verify) emit(session, verifyStep(session.verify));
    messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
  }
  record.toolCalls = traced;
  if (calls.length === 0) messages.push({ role: "user", content: NUDGE });
  else if (research.length > 0 && !state.accepted) {
    const inspected = [...session.ctx.touchedCreators].map(parseCreatorKey);
    const left = { usd: Math.max(0, budget.spendableUsd), instagramUsd: instagramLeft(session) };
    messages.push({ role: "user", content: progressNote(inspected, left, budget.limitUsd, MAX_TURNS - turn, session.intake.wanted, session.ctx.allowedPlatforms) });
  }
  return null;
}

async function lookUpFinish(session: Session, parsed: FinishArgs, traced: TraceToolCall[]): Promise<void> {
  const needsCountry = withQuestionChecks(session.ctx.questionChecks, parsed.checks).some((c) => c.kind === "proof_region");
  await lookUpListed(session, [...parsed.creators, ...parsed.closeNamed], needsCountry, traced);
}

/**
 * Before a finish is checked, fetches the profile of each creator it lists or names as close that has
 * none, and, only when the finish has a country limit (`needsCountry`), the home country of each never
 * asked about, so its follower and country limits are decided on facts; the lookup is a step of its
 * own, with its spend.
 */
async function lookUpListed(session: Session, named: Named[], needsCountry: boolean, traced: TraceToolCall[]): Promise<void> {
  const want = handlesToLookUp(session.ctx, named, needsCountry);
  if (want.profiles.length === 0 && want.countries.length === 0) return;
  const done = await lookUp(session.ctx, want, sinceStart(session));
  want.profiles.filter((c) => session.ctx.store.getCreator(c.handle, c.platform)).forEach((c) => session.lookedUp.add(creatorKey(c.platform, c.handle)));
  traced.push(done);
  emit(session, toolStep(done, () => null, () => null));
}

/**
 * A rejected finish checked again: any newly evidenced creators it names get their profile and, if
 * this finish has a country limit, home country first; its limits are then decided on the evidence
 * as it stands now (a later search can change a video's region), and its failed claims removed and listed.
 */
async function checkAgain(
  session: Session,
  fallback: NonNullable<FinishState["fallback"]>,
  traced: TraceToolCall[],
): Promise<{ kept: FinishArgs; failures: DroppedClaim[] }> {
  await lookUpFinish(session, fallback.parsed, traced);
  const checked = checkFinish(session, fallback.parsed);
  const failures = fallback.contactsRemoved > 0 ? [CONTACT_IN_TEXT, ...checked.failures] : checked.failures;
  return { kept: checked.kept, failures: [...failures, ...checked.notes] };
}

async function handleFinish(
  session: Session,
  parsed: FinishArgs,
  contactsRemoved: number,
  noMoreTurns: boolean,
  state: FinishState,
  traced: TraceToolCall[],
): Promise<Record<string, unknown>> {
  const checked = checkFinish(session, parsed);
  // Validation can move a close nominee into creators, so both lists are judged as it kept them.
  if (isEmptyFinish({ ...parsed, creators: checked.kept.creators, close: checked.kept.close })) {
    state.rejectedOnce = true;
    return { accepted: false, error: "the finish was empty: write the answer and call finish again" };
  }
  const failures = contactsRemoved > 0 ? [CONTACT_IN_TEXT, ...checked.failures] : checked.failures;
  if (failures.length > 0 && !state.rejectedOnce && !noMoreTurns) {
    state.rejectedOnce = true;
    state.fallback = { parsed, contactsRemoved };
    return { accepted: false, failed_claims: failures, instruction: "Fix or remove these claims and call finish again." };
  }
  // A retry that lists fewer creators than the rejected finish's passing claims would leave the visitor with less (q04, 2026-12-05).
  const fallbackMax = state.fallback ? state.fallback.parsed.creators.length + state.fallback.parsed.closeNamed.length : 0;
  const again = state.fallback && checked.kept.creators.length < fallbackMax ? await checkAgain(session, state.fallback, traced) : null;
  const earlier = again && checked.kept.creators.length < again.kept.creators.length ? again : null;
  const done = await verifyAccepted(session, earlier?.kept ?? checked.kept);
  state.accepted = done.kept;
  state.dropped = earlier ? [...earlier.failures, ...done.notes] : [...failures, ...checked.notes, ...done.notes];
  if (earlier) return { accepted: true, kept: "the claims that passed in the earlier finish, which listed more creators" };
  return failures.length ? { accepted: true, dropped_claims: failures } : { accepted: true };
}

function failedTurn(session: Session, turn: number, note: string, startedMs = sinceStart(session)): TraceTurn {
  return { turn, model: null, startedMs, ms: 0, costUsd: 0, finishReason: null, attempts: [], content: "", toolCalls: [], note };
}
