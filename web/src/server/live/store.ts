import { randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, isNull, not, or, sql } from "drizzle-orm";
import { db, type Db } from "@/db";
import { ownerAlive } from "@/db/owner";
import { runs } from "@/db/schema";
import type { LiveStatus } from "@/data/live";
import type { Tier } from "@/data/types";
import type { WalletStop } from "@/server/wallet/walletFetch";

/**
 * Every live question is one row of `runs`; nothing here is sent to a browser as is. `record` is the
 * core's private record (`RunOutput`) and is read only by `readThreadRecords`, for Reveal and follow-ups; `display` is the
 * core's display object, the only answer a browser gets; the asker and the removed mark never leave the server.
 * A wallet question is private: `src/server/liveRun.ts` shows it to its asker only, and the front page never lists it.
 * A follow-up is a row of its own whose `parentId` is its thread's first question; lists show first questions only.
 */

const ID = /^[0-9a-f]{12}$/;

/** A transaction or the pool: what a write that may be part of a larger transaction runs on. */
export type Tx = Pick<Db, "insert" | "update" | "select" | "execute" | "delete">;

/** The question and where it stands. */
export interface RunMeta {
  id: string;
  question: string;
  startedAt: string;
  status: LiveStatus;
  /** Why a failed run stopped, in plain words. */
  error: string | null;
  finishedAt: string | null;
}

/** A run as the server reads it: its meta, who asked on which tier, its display object and progress, and whether its process still lives. */
export interface StoredRun<Display, Progress> extends RunMeta {
  askerId: string;
  /** The thread's first question for a follow-up; null for a first question. */
  parentId: string | null;
  tier: Tier;
  walletStop: WalletStop | null;
  /** False while a finished run's images are still being saved, or were left part-way. */
  mediaSaved: boolean;
  display: Display | null;
  progress: Progress[];
  ownerAlive: boolean;
}

export function isRunId(id: string): boolean {
  return ID.test(id);
}

export function newRunId(): string {
  return randomBytes(6).toString("hex");
}

const iso = (at: Date | null): string | null => (at === null ? null : at.toISOString());

const columns = {
  id: runs.id,
  question: runs.question,
  status: runs.status,
  error: runs.error,
  startedAt: runs.startedAt,
  finishedAt: runs.finishedAt,
  askerId: runs.askerId,
  tier: runs.tier,
  walletStop: runs.walletStop,
  mediaSavedAt: runs.mediaSavedAt,
  display: runs.display,
  progress: runs.progress,
  ownerAlive: ownerAlive(runs.owner),
  parentId: runs.parentId,
};

function select() {
  return db().select(columns).from(runs);
}

type Row = Awaited<ReturnType<typeof select>>[number];

function toStored<Display, Progress>({ mediaSavedAt, ...row }: Row): StoredRun<Display, Progress> {
  return {
    ...row,
    mediaSaved: mediaSavedAt !== null,
    startedAt: row.startedAt.toISOString(),
    finishedAt: iso(row.finishedAt),
    display: row.display as Display | null,
    progress: row.progress as Progress[],
  };
}

/**
 * Takes the lock every admission and every removal takes, in every process, until `tx` ends: no two admissions can
 * both take the last place, and no follow-up can be admitted into a thread while it is being removed.
 */
export async function lockAdmissions(tx: Tx): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('admit run'))`);
}

/** Saves a new running question, owned by this process, inside the transaction that admitted it; a follow-up names its thread's first question. */
export async function insertRun(tx: Tx, meta: RunMeta, askerId: string, owner: number, tier: Tier, parentId: string | null = null): Promise<void> {
  await tx.insert(runs).values({
    parentId,
    ...meta,
    startedAt: new Date(meta.startedAt),
    finishedAt: null,
    askerId,
    tier,
    owner,
    progress: [],
  });
}

/** A run that is not removed, or null. */
export async function readStoredRun<Display, Progress>(id: string): Promise<StoredRun<Display, Progress> | null> {
  if (!isRunId(id)) return null;
  const [row] = await select().where(and(eq(runs.id, id), isNull(runs.removedAt)));
  return row === undefined ? null : toStored(row);
}

/** The rows of the thread whose first question is `rootId` that are not removed: none when that is not a first question. */
export const inThread = (rootId: string) => and(or(and(eq(runs.id, rootId), isNull(runs.parentId)), eq(runs.parentId, rootId)), isNull(runs.removedAt));

/**
 * A thread that is not removed: its first question, then its follow-ups in the order they were asked; empty for an
 * unknown, removed or follow-up id.
 */
export async function readThreadRuns<Display, Progress>(rootId: string): Promise<StoredRun<Display, Progress>[]> {
  if (!isRunId(rootId)) return [];
  const rows = (await select().where(inThread(rootId)).orderBy(asc(runs.startedAt))).map((row) => toStored<Display, Progress>(row));
  const root = rows.find((row) => row.id === rootId);
  return root === undefined ? [] : [root, ...rows.filter((row) => row !== root)];
}

/** Who asked a run that is not removed, on which tier, and its thread's first question if it is a follow-up; null for any other id. */
export async function readRunParent(id: string): Promise<{ id: string; parentId: string | null; tier: Tier; askerId: string } | null> {
  if (!isRunId(id)) return null;
  const [row] = await db()
    .select({ id: runs.id, parentId: runs.parentId, tier: runs.tier, askerId: runs.askerId })
    .from(runs)
    .where(and(eq(runs.id, id), isNull(runs.removedAt)));
  return row ?? null;
}

/** Each finished turn of a thread that is not removed, oldest first: its display object and the core's private record, which never leaves the server. */
export async function readThreadRecords<Display, Output>(rootId: string): Promise<{ id: string; display: Display; record: Output }[]> {
  if (!isRunId(rootId)) return [];
  const rows = await db()
    .select({ id: runs.id, display: runs.display, record: runs.record })
    .from(runs)
    .where(and(inThread(rootId), eq(runs.status, "done")))
    .orderBy(asc(runs.startedAt));
  return rows.filter((row) => row.display !== null && row.record !== null).map((row) => ({ id: row.id, display: row.display as Display, record: row.record as Output }));
}

/** Finished public first questions that are not removed, newest first, for the front page. */
export async function finishedRuns<Display, Progress>(): Promise<StoredRun<Display, Progress>[]> {
  const rows = await select()
    .where(and(eq(runs.status, "done"), eq(runs.tier, "free"), isNull(runs.removedAt), isNull(runs.parentId)))
    .orderBy(desc(runs.startedAt));
  return rows.map((row) => toStored<Display, Progress>(row));
}

/** This account's first questions that are not removed, newest first, at most `limit` of them, and how many it has in all. */
export async function askedRuns<Display, Progress>(askerId: string, limit: number): Promise<{ runs: StoredRun<Display, Progress>[]; total: number }> {
  const mine = and(eq(runs.askerId, askerId), isNull(runs.removedAt), isNull(runs.parentId));
  const rows = await select().where(mine).orderBy(desc(runs.startedAt)).limit(limit);
  const [row] = await db().select({ n: count() }).from(runs).where(mine);
  return { runs: rows.map((r) => toStored<Display, Progress>(r)), total: row?.n ?? 0 };
}

export async function saveProgress(id: string, progress: unknown[]): Promise<void> {
  await db().update(runs).set({ progress }).where(eq(runs.id, id));
}

/** Ends a running question once, in `tx` when given: a run another process already ended is left as it is. */
export async function finishRun(
  id: string,
  outcome: { status: "done" | "failed"; error: string | null; walletStop?: WalletStop | null; record?: unknown; display?: unknown },
  tx: Tx = db(),
): Promise<boolean> {
  const ended = await tx
    .update(runs)
    .set({ ...outcome, finishedAt: new Date() })
    .where(and(eq(runs.id, id), eq(runs.status, "running")))
    .returning({ id: runs.id });
  return ended.length > 0;
}

/**
 * Removes a whole thread, its first question and every follow-up in one statement, for its asker only, under the
 * admission lock so no follow-up is admitted into it meanwhile. A follow-up's id is missing: only a whole thread is
 * removed. Another account's wallet thread is missing to it, as everywhere.
 */
export async function markRemoved(id: string, askerId: string): Promise<"removed" | "not-asker" | "missing"> {
  if (!isRunId(id)) return "missing";
  return db().transaction(async (tx) => {
    await lockAdmissions(tx);
    const [root] = await tx
      .select({ askerId: runs.askerId, tier: runs.tier })
      .from(runs)
      .where(and(eq(runs.id, id), isNull(runs.parentId), isNull(runs.removedAt)));
    if (root === undefined || (root.tier === "wallet" && root.askerId !== askerId)) return "missing";
    if (root.askerId !== askerId) return "not-asker";
    await tx.update(runs).set({ removedAt: new Date() }).where(inThread(id));
    return "removed";
  });
}

/** Questions being researched now across every process, or by one asker; a run whose process died does not count. */
export async function runsInFlight(tx: Tx, askerId?: string): Promise<number> {
  const [row] = await tx
    .select({ n: count() })
    .from(runs)
    .where(and(eq(runs.status, "running"), sql`${ownerAlive(runs.owner)}`, askerId === undefined ? undefined : eq(runs.askerId, askerId)));
  return row?.n ?? 0;
}

/**
 * Takes over saving a finished run's images when the process that was saving them is gone, for this process,
 * by rewriting `owner` to a live one. The row is locked first, so the update that checks the old owner is dead
 * is a statement of its own and sees the owner a reader before it wrote: of two readers, in one process or two,
 * only the first gets true. (Checked in the update alone, a blocked second reader rechecks against the lock
 * table as it was when it started, finds the old owner still dead, and claims too.)
 */
export async function claimMediaSave(id: string, owner: number): Promise<boolean> {
  return db().transaction(async (tx) => {
    await tx.select({ id: runs.id }).from(runs).where(eq(runs.id, id)).for("update");
    const claimed = await tx
      .update(runs)
      .set({ owner })
      .where(and(eq(runs.id, id), eq(runs.status, "done"), isNull(runs.mediaSavedAt), not(ownerAlive(runs.owner))))
      .returning({ id: runs.id });
    return claimed.length > 0;
  });
}

export async function markMediaSaved(id: string): Promise<void> {
  await db().update(runs).set({ mediaSavedAt: new Date() }).where(eq(runs.id, id));
}
