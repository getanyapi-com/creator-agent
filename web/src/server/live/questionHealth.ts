import { gt, sql } from "drizzle-orm";
import { PLATFORMS, runAgent } from "../../../../src/index.ts";
import { db } from "@/db";
import { runs } from "@/db/schema";
import { config } from "@/server/config";
import { walletBalanceUsd } from "@/server/wallet/balance";
import { logRunFailure } from "./runEnd";
import { runServices } from "./services";

/**
 * Whether questions get answers here, for a monitor to ask (`/api/health/questions`). The app asks itself a real
 * question, on the path a visitor's takes: every outage so far was somewhere no ping looked, and no question was
 * answered from 2026-12-08 to 22 while `/api/health` said all was well. It is asked only when the monitor's visit finds
 * the last answer old, takes about a minute and a third of a cent, watches no video, and is not saved as a thread.
 */
const QUESTION = "Find one TikTok creator and one Instagram creator who make pottery";

const HOUR_MS = 3_600_000;
/** How long an answer stands for: a passed one six hours, a failed one until the monitor's next hourly visit. */
const PASSED_MS = 6 * HOUR_MS;
const FAILED_MS = HOUR_MS / 2;
/** No question takes this long; one that does will not end. */
const HUNG_MS = HOUR_MS / 2;
/** About fifty free questions' data: what is left for somebody to act on before visitors lose theirs. */
const LOW_BALANCE_USD = 1;
/** Real questions that ended in the last two hours, all of them failed, before that counts as an outage. */
const FAILED_QUESTIONS = 3;

interface Asked {
  runningSince: number | null;
  testedAt: number | null;
  problem: string | null;
}

/** Next bundles this module once per layer, so what the one process knows lives on globalThis, as its database pool does. */
const holder = globalThis as typeof globalThis & { __creatorQuestionHealth?: Asked };

/** Asks the question; null when it was answered with a creator and both networks gave videos. */
async function problemNow(): Promise<string | null> {
  const balance = await walletBalanceUsd(config().ANYAPI_HOUSE_API_KEY);
  if (balance === "invalid") return "AnyAPI refuses this instance's key";
  if (balance < LOW_BALANCE_USD) return "the AnyAPI balance that pays for free questions is nearly empty";
  const { answer, evidence } = await runAgent(QUESTION, { kind: "free" }, await runServices());
  const silent = PLATFORMS.filter((platform) => !evidence.videos.some((video) => (video.platform ?? "tiktok") === platform));
  if (silent.length > 0) return `the test question got no videos from ${silent.join(" or ")}`;
  return answer.creators.length === 0 ? "the test question named no creator" : null;
}

async function ask(asked: Asked): Promise<void> {
  asked.runningSince = Date.now();
  asked.problem = await problemNow().catch((err: unknown) => {
    logRunFailure("self-test", err);
    return "the test question could not run";
  });
  asked.testedAt = Date.now();
  asked.runningSince = null;
}

async function everyQuestionFailed(): Promise<boolean> {
  const ended = (status: string) => sql<number>`count(*) filter (where ${runs.status} = ${status})`.mapWith(Number);
  const [last] = await db()
    .select({ done: ended("done"), failed: ended("failed") })
    .from(runs)
    .where(gt(runs.startedAt, new Date(Date.now() - 2 * HOUR_MS)));
  return last !== undefined && last.done === 0 && last.failed >= FAILED_QUESTIONS;
}

/** What is wrong with answering questions, or null; `testedAt` is null until this process's first test ends. */
export async function questionHealth(): Promise<{ problem: string | null; testedAt: string | null }> {
  const asked = (holder.__creatorQuestionHealth ??= { runningSince: null, testedAt: null, problem: null });
  const now = Date.now();
  const due = asked.testedAt === null || now - asked.testedAt > (asked.problem === null ? PASSED_MS : FAILED_MS);
  if (due && asked.runningSince === null) void ask(asked);
  const hung = asked.runningSince !== null && now - asked.runningSince > HUNG_MS;
  const problem = hung ? "the test question never ended" : (await everyQuestionFailed()) ? "every question of the last two hours failed" : asked.problem;
  return { problem, testedAt: asked.testedAt === null ? null : new Date(asked.testedAt).toISOString() };
}
