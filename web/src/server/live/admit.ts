import { and, eq, isNull } from "drizzle-orm";
import type { Allowance } from "@/auth/allowance";
import { claimQuestion, QUESTIONS_AT_ONCE, releaseQuestion } from "@/auth/questionQuota";
import type { Tier } from "@/data/types";
import { db } from "@/db";
import { heldOwner, ownerAlive } from "@/db/owner";
import { runs } from "@/db/schema";
import { config } from "@/server/config";
import type { ProgressEvent } from "./displayTypes";
import { houseCapReached } from "./houseSpend";
import { lastSpent, RESTARTED } from "./runEnd";
import { finishRun, inThread, insertRun, lockAdmissions, runsInFlight, type RunMeta, type Tx } from "./store";

export type Admission =
  | { admitted: true }
  | { refused: "none-left"; allowance: Allowance }
  | { refused: "busy" }
  | { refused: "at-once" }
  | { refused: "house-cap"; tier: Tier }
  | { refused: "missing" }
  | { refused: "not-asker" }
  | { refused: "thread-busy" }
  | { refused: "wallet-required" };

type Refusal = Exclude<Admission, { admitted: true }>;

/**
 * Why a follow-up may not join the thread whose first question is `rootId`, or null when it may. Only that question's
 * asker may follow up; another account's wallet thread is missing to it, as everywhere. A wallet thread is private,
 * so a follow-up asked there off the wallet, which would be public, is refused. A turn of the thread still running in
 * a live process holds the thread; one whose process died is ended here as the read of it would end it (`settle` in
 * `src/server/liveRun.ts`), its question given back when it had spent nothing, so a restart never holds a thread.
 */
async function threadRefusal(tx: Tx, rootId: string, askerId: string, tier: Tier): Promise<Refusal | null> {
  const [root] = await tx
    .select({ askerId: runs.askerId, tier: runs.tier })
    .from(runs)
    .where(and(eq(runs.id, rootId), isNull(runs.parentId), isNull(runs.removedAt)));
  if (root === undefined || (root.tier === "wallet" && root.askerId !== askerId)) return { refused: "missing" };
  if (root.askerId !== askerId) return { refused: "not-asker" };
  if (root.tier === "wallet" && tier !== "wallet") return { refused: "wallet-required" };
  const running = await tx
    .select({ id: runs.id, progress: runs.progress, alive: ownerAlive(runs.owner) })
    .from(runs)
    .where(and(inThread(rootId), eq(runs.status, "running")));
  for (const turn of running.filter((r) => !r.alive)) {
    const ended = await finishRun(turn.id, { status: "failed", error: RESTARTED, walletStop: null }, tx);
    if (ended && lastSpent(turn.progress as ProgressEvent[]) === 0) await releaseQuestion(turn.id, tx);
  }
  return running.some((r) => r.alive) ? { refused: "thread-busy" } : null;
}

/**
 * Decides whether a question may start, and if so counts it and saves it as running, all in one transaction
 * under one lock every admission and every removal in every process takes, so no two can both take the last place
 * and no follow-up joins a thread being removed. A process whose owner lock is gone admits nothing, since its runs
 * would not be counted. A follow-up (`parentId`, its thread's first question) is checked against its thread first.
 * The house ceilings, the instance's places (RUNS_IN_FLIGHT, when set) and the account's questions at once
 * (QUESTIONS_AT_ONCE, free or wallet, except on a self-hosted instance) are checked before the account's count, so a
 * question refused for any of them is not counted. A wallet question is not counted at all: the two-a-day limit is the free tier's.
 */
export async function admitRun(meta: RunMeta, askerId: string, tier: Tier, parentId: string | null = null): Promise<Admission> {
  return db().transaction(async (tx): Promise<Admission> => {
    await lockAdmissions(tx);
    const owner = await heldOwner(tx);
    const thread = parentId === null ? null : await threadRefusal(tx, parentId, askerId, tier);
    if (thread !== null) return thread;
    if (await houseCapReached(tx, tier)) return { refused: "house-cap", tier };
    const { RUNS_IN_FLIGHT, SELF_HOSTED } = config();
    if (RUNS_IN_FLIGHT !== undefined && (await runsInFlight(tx)) >= RUNS_IN_FLIGHT) return { refused: "busy" };
    if (!SELF_HOSTED && (await runsInFlight(tx, askerId)) >= QUESTIONS_AT_ONCE) return { refused: "at-once" };
    if (tier === "free") {
      const claim = await claimQuestion(tx, askerId, meta.id);
      if (!claim.allowed) return { refused: "none-left", allowance: claim.allowance };
    }
    await insertRun(tx, meta, askerId, owner, tier, parentId);
    return { admitted: true };
  });
}
