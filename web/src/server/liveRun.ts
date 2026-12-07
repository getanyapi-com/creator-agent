import {
  creatorKey,
  FREE_BUDGET_USD,
  priorSummaryFrom,
  revealContact,
  runAgent,
  toDisplay,
  type Platform,
  type PriorContext,
  type ProgressEvent,
  type RevealedContact,
  type RunOutput,
  type Tier as CoreTier,
} from "../../../src/index.ts";
import { releaseQuestion } from "@/auth/questionQuota";
import { toThread } from "@/data/adapter";
import { feedItem } from "@/data/fixtures";
import type { LiveRun } from "@/data/live";
import type { FeedItem, OwnFeedItem, Tier } from "@/data/types";
import { db } from "@/db";
import { processOwner } from "@/db/owner";
import { admitRun, type Admission } from "./live/admit";
import type { DisplayRun } from "./live/displayTypes";
import { houseKinds, RunSpend, writeSpend, type SpendRow, type SpendSnapshot } from "./live/houseSpend";
import { liveProgress } from "./live/liveSteps";
import { retryMediaMark, saveMedia, savedMedia, savedMediaForThread } from "./live/media";
import { watchModelFailures } from "./live/modelFailures";
import { endRun, lastSpent, logNotStarted, logRunFailure, logWriteFailure, RESTARTED, retryEnd, retryEnds } from "./live/runEnd";
import { runServices, trackSpend } from "./live/services";
import {
  askedRuns,
  claimMediaSave,
  finishedRuns,
  markRemoved,
  newRunId,
  readRunParent,
  readStoredRun,
  readThreadRecords,
  readThreadRuns,
  saveProgress,
  type RunMeta,
  type StoredRun,
} from "./live/store";
import { walletFetch, type WalletStop } from "./wallet/walletFetch";

export { readMedia } from "./live/media";

/**
 * The one module in web/ that runs the agent core: start a question, read where it stands, list
 * finished public ones for the front page, read a creator's bio email for Reveal, and let the asker remove
 * it. A wallet question's data is paid from the asker's AnyAPI wallet, and the question is private: to anyone
 * but its asker it does not exist. Its asker may follow a question up in its thread; the thread's first question
 * decides who sees every turn of it. Runs go on inside the server process that admitted them after the request that started them
 * returns. The core's private record stays in the database; a browser only ever gets the core's
 * progress events, relabelled by `liveProgress`, and its display object.
 */

type Stored = StoredRun<DisplayRun, ProgressEvent>;

/** A run only fails here when the core could not start or threw; its error text stays on the server. */
const FAILED = "Something went wrong on our side.";
/** A run the core finished without one paid call, such as when every model call was refused before it ran. */
const NOT_STARTED = "The research could not start.";

/** What a run that never opened its budget has spent. */
const NOTHING: SpendSnapshot = { spent: { data: 0, model: 0 }, reserved: { data: 0, model: 0 } };

/** A run that fails having spent nothing, however it failed, gives its asker the question back. */
function failedFor(id: string, error: string, spentUsd: number, rows: SpendRow[], walletStop: WalletStop | null = null): Promise<void> {
  return endRun(id, { status: "failed", error, walletStop }, rows, async () => {
    if (spentUsd === 0) await releaseQuestion(id);
  });
}

/** The core's tier: a wallet question keeps the free question's budget, $0.10 (decided 2026-11-20); raising it is the owner's decision. */
function coreTier(tier: Tier): CoreTier {
  return tier === "free" ? { kind: "free" } : { kind: "wallet", budgetUsd: FREE_BUDGET_USD };
}

/**
 * What a follow-up starts from: every finished turn of its thread as its gated display object and intake show it,
 * and the evidence, contacts and cursors of the latest, which holds every earlier turn's (`hydratePrior`).
 */
async function priorFor(rootId: string): Promise<PriorContext | undefined> {
  const done = await readThreadRecords<DisplayRun, RunOutput>(rootId);
  const latest = done.at(-1)?.record;
  if (latest === undefined) return undefined;
  const turns = done.map((turn) => priorSummaryFrom(turn.display, turn.record.intake));
  return { turns, evidence: latest.evidence, contacts: latest.contacts, ...(latest.cursors ? { cursors: latest.cursors } : {}) };
}

async function execute(meta: RunMeta, askerId: string, tier: Tier, rootId: string | null = null): Promise<void> {
  const wallet = tier === "wallet" ? walletFetch(askerId) : null;
  const walletStop = () => wallet?.stop() ?? null;
  const progress: ProgressEvent[] = [];
  let tracked: ReturnType<typeof trackSpend> | null = null;
  const spend = new RunSpend(houseKinds(tier));
  const rows = () => spend.rows(tracked?.spent() ?? NOTHING);
  // Progress and spend are written in the order they happen, one write at a time. A failed write is logged and
  // the research goes on: the next write carries the whole state. The final one ends the run (`endRun`).
  let writes = Promise.resolve();
  const write = (what: "progress" | "spend", step: () => Promise<void>) => (writes = writes.then(step).catch((err: unknown) => logWriteFailure(meta.id, what, err)));
  const onProgress = (event: ProgressEvent) => {
    progress.push(event);
    const snapshot = [...progress];
    write("progress", () => saveProgress(meta.id, snapshot));
    write("spend", () => writeSpend(db(), meta.id, rows()));
  };
  try {
    tracked = trackSpend(await runServices(wallet?.fetchFn ?? null));
    const watched = watchModelFailures(tracked.services);
    const prior = rootId === null ? undefined : await priorFor(rootId);
    const output = await runAgent(meta.question, coreTier(tier), watched.services, onProgress, prior);
    await writes;
    if (output.costs.dataUsd <= 0 && output.costs.modelUsd <= 0) {
      logNotStarted(meta.id, watched.failures);
      return await failedFor(meta.id, NOT_STARTED, 0, rows(), walletStop());
    }
    const display = toDisplay(output);
    await endRun(meta.id, { status: "done", error: null, walletStop: walletStop(), record: output satisfies RunOutput, display }, rows(), async () => {
      void saveMedia(meta.id, display).catch(() => undefined);
    });
  } catch (err) {
    logRunFailure(meta.id, err);
    await writes;
    await failedFor(meta.id, FAILED, lastSpent(progress), rows(), walletStop());
  }
}

type Refusal = Exclude<Admission, { admitted: true }>;

const newMeta = (question: string): RunMeta => ({ id: newRunId(), question: question.trim(), startedAt: new Date().toISOString(), status: "running", error: null, finishedAt: null });

/** Starts the agent on a question for this account, on the tier the server grants it, and returns the new thread's id at once, or why it may not start. */
export async function startRun(question: string, askerId: string, tier: Tier): Promise<{ id: string } | Refusal> {
  const meta = newMeta(question);
  await retryEnds();
  const admission = await admitRun(meta, askerId, tier);
  if (!("admitted" in admission)) return admission;
  void execute(meta, askerId, tier);
  return { id: meta.id };
}

/**
 * Starts a follow-up in the thread whose first question is `rootId`, for that question's asker, on the tier the server
 * grants them, from what the thread's finished turns left; returns the follow-up's id and its thread's at once, or why it may not start.
 */
export async function startFollowUp(rootId: string, question: string, askerId: string, tier: Tier): Promise<{ id: string; rootId: string } | Refusal> {
  const meta = newMeta(question);
  await retryEnds();
  const admission = await admitRun(meta, askerId, tier, rootId);
  if (!("admitted" in admission)) return admission;
  void execute(meta, askerId, tier, rootId);
  return { id: meta.id, rootId };
}

/** Whether this account asked this live thread's first question, the one whose asker may follow it up or remove it. */
export async function askedBy(id: string, userId: string | null): Promise<boolean> {
  const run = userId === null ? null : await readRunParent(id);
  return run !== null && run.parentId === null && run.askerId === userId;
}

/**
 * A question this process could not end is tried again here. A running question whose process died is ended
 * here, the first time anyone reads it; its house spend stays as its last spend write left it, which is what was
 * billed by then plus what was reserved then for calls whose bill is unknown, and nothing billed after that write.
 * A finished one whose images were left part-way by a process that died has the save taken over by this process, once;
 * one whose images this process saved but could not mark saved is marked here.
 */
async function settle(stored: Stored): Promise<Stored> {
  const ended = await retryEnd(stored.id);
  const marked = await retryMediaMark(stored.id).catch(() => false);
  const run = ended || marked ? ((await readStoredRun<DisplayRun, ProgressEvent>(stored.id)) ?? stored) : stored;
  if (run.ownerAlive) return run;
  if (run.status === "done" && !run.mediaSaved && run.display !== null && (await claimMediaSave(run.id, await processOwner()))) {
    void saveMedia(run.id, run.display).catch(() => undefined);
  }
  if (run.status !== "running") return run;
  await failedFor(run.id, RESTARTED, lastSpent(run.progress), []);
  return (await readStoredRun<DisplayRun, ProgressEvent>(run.id)) ?? run;
}

/**
 * Where a live question stands, as a browser may receive it. `viewerId` is the signed-in account, if
 * any: only the asker gets the typed question back while there is no display object, because only the
 * display object's question has passed the core's gate.
 */
function toLiveRun(run: Stored, viewerId: string | null, media: Record<string, string>): LiveRun {
  const display = run.status === "done" ? run.display : null;
  const startedMs = Date.parse(run.startedAt);
  return {
    id: run.id,
    status: run.status,
    askedAt: run.startedAt,
    elapsedMs: Date.now() - startedMs,
    wallMs: run.finishedAt === null ? null : Date.parse(run.finishedAt) - startedMs,
    question: display === null && viewerId !== null && run.askerId === viewerId ? run.question : null,
    error: run.error,
    tier: run.tier,
    walletStop: run.walletStop,
    limitUsd: FREE_BUDGET_USD,
    progress: display === null ? liveProgress(run.progress) : [],
    display,
    media: display === null ? {} : media,
    // The answer is shown at once; its images are saved after it (`saveMedia`), and the page keeps asking until they are.
    imagesPending: display !== null && !run.mediaSaved,
  };
}

/** Whether this viewer may see the thread whose first question this is: a public one anyone, a wallet one its asker only. */
const visibleTo = (root: { tier: Tier; askerId: string }, viewerId: string | null): boolean => root.tier === "free" || root.askerId === viewerId;

/**
 * Where a live thread stands, its first question with its follow-ups, each turn settled as a read settles it and
 * shown with the thread's saved images; null for an unknown, removed or follow-up id, and for someone else's wallet thread.
 */
export async function readRun(id: string, viewerId: string | null): Promise<LiveRun | null> {
  const stored = await readThreadRuns<DisplayRun, ProgressEvent>(id);
  if (stored[0] === undefined || !visibleTo(stored[0], viewerId)) return null;
  const turns = await Promise.all(stored.map(settle));
  const media = await savedMediaForThread(turns.map((turn) => turn.id));
  const [root, ...followUps] = turns.map((turn) => toLiveRun(turn, viewerId, media));
  return followUps.length === 0 ? root! : { ...root!, followUps };
}

/** The thread a follow-up belongs to, when this viewer may see it; null for any other id. */
export async function readRedirectRoot(id: string, viewerId: string | null): Promise<string | null> {
  const run = await readRunParent(id);
  const root = run?.parentId == null ? null : await readRunParent(run.parentId);
  return root !== null && root.parentId === null && visibleTo(root, viewerId) ? root.id : null;
}

/** Finished public questions for the front page, newest first. */
export async function liveFeed(): Promise<FeedItem[]> {
  const finished = await finishedRuns<DisplayRun, ProgressEvent>();
  const media = await savedMedia(finished.map((run) => run.id));
  return finished.flatMap((stored) => {
    const run = toLiveRun(stored, null, media.get(stored.id) ?? {});
    if (run.display === null) return [];
    return [feedItem(toThread({ ...run, display: run.display, media: (name) => run.media[name] }))];
  });
}

/**
 * How many of an account's own questions the front page shows: two full rows of its question grid at its widest,
 * three columns (`HomePage`), so the public questions still start near the top.
 */
const YOUR_QUESTIONS = 6;

/** The signed-in account's own questions that are not removed, newest first, and how many it has in all; never anyone else's. */
export async function yourQuestions(askerId: string): Promise<{ items: OwnFeedItem[]; total: number }> {
  const { runs: mine, total } = await askedRuns<DisplayRun, ProgressEvent>(askerId, YOUR_QUESTIONS);
  const settledRuns = await Promise.all(mine.map(settle));
  const media = await savedMedia(settledRuns.map((run) => run.id));
  const items = settledRuns.map((stored): OwnFeedItem => {
    const run = toLiveRun(stored, askerId, media.get(stored.id) ?? {});
    const item: FeedItem =
      run.display === null
        ? { id: run.id, question: stored.question, askedAt: run.askedAt, creatorCount: 0, totalUsd: lastSpent(stored.progress), creators: [] }
        : feedItem(toThread({ ...run, display: run.display, media: (name) => run.media[name] }));
    return { ...item, private: stored.tier === "wallet", status: run.status };
  });
  return { items, total };
}

/**
 * The contact details the core found in this creator's public bio and profile link on `platform`, read from the private
 * records at the moment of a Reveal, for a creator (or close creator) a finished turn of the thread shows on that network
 * and says has some; the newest turn that found any wins. Null when there are none, undefined when the thread is unknown to this viewer.
 */
export async function revealBioContact(id: string, handle: string, viewerId: string, platform: Platform = "tiktok"): Promise<RevealedContact | null | undefined> {
  const root = await readRunParent(id);
  if (root === null || root.parentId !== null || !visibleTo(root, viewerId)) return undefined;
  const done = (await readThreadRecords<DisplayRun, RunOutput>(id)).reverse();
  // The same handle on TikTok and Instagram is two creators; a creator saved before Instagram is on TikTok.
  const asked = creatorKey(platform, handle);
  const shown = done.flatMap((turn) => [...turn.display.creators, ...(turn.display.close ?? [])]).filter((c) => creatorKey(c.platform ?? "tiktok", c.handle) === asked);
  const creator = shown.find((c) => c.hasPublicContact ?? c.hasPublicEmail);
  if (creator === undefined) return null;
  for (const { record } of done) {
    const contact = revealContact(record, creator.handle, platform);
    if (contact.email !== null || contact.linkInBio !== null || contact.instagram !== null) return contact;
  }
  return null;
}

/** Takes a whole live thread off the front page and its link, for its asker only; another account's wallet thread is missing to it, as everywhere. */
export function removeRun(id: string, userId: string): Promise<"removed" | "not-asker" | "missing"> {
  return markRemoved(id, userId);
}
