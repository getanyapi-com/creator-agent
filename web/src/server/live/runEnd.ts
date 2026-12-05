import { DrizzleQueryError } from "drizzle-orm";
import { stripContacts } from "../../../../src/contacts.ts";
import { db } from "@/db";
import { writeSpend, type SpendRow } from "./houseSpend";
import type { ModelFailure } from "./modelFailures";
import { finishRun } from "./store";

type Outcome = Parameters<typeof finishRun>[1];

/** Why a write failed, fit for the server log: never a query's parameters, which carry a run's progress and so words of its question. */
function reason(err: unknown): string {
  const shown = err instanceof DrizzleQueryError ? err.cause : err;
  return shown instanceof Error ? shown.message : "unknown error";
}

/** Logs a failed write of a live run on the server, by run id and what was being written. */
export function logWriteFailure(runId: string, write: "progress" | "spend" | "end" | "give-back", err: unknown): void {
  console.error(`live run ${runId}: the ${write} write failed: ${reason(err)}`);
}

/** The settings that hold a credential: the gateway keys, the Clerk secret key, the token encryption key and the database URL with its password. */
const SECRET_SETTINGS = ["ANYAPI_HOUSE_API_KEY", "SURPLUS_API_KEY", "CLERK_SECRET_KEY", "APP_ENCRYPTION_KEY", "DATABASE_URL"] as const;

/**
 * The text with every configured secret's value replaced, longest first so no part of one that holds another is
 * left. A key can reach an error message: fetch quotes a header value it refuses, such as `Bearer <key>` with a newline in it.
 */
function withoutSecrets(text: string): string {
  const values = SECRET_SETTINGS.map((name) => process.env[name]).filter((value): value is string => value !== undefined && value !== "");
  return values.sort((a, b) => b.length - a.length).reduce((shown, value) => shown.replaceAll(value, "[secret removed]"), text);
}

/** Text from outside the code, fit for the server log: every configured secret and every contact detail removed. */
function scrubbed(text: string): string {
  return stripContacts(withoutSecrets(text), "user").clean;
}

/**
 * Logs on the server why a run failed with an exception, by run id: the error's message with every configured
 * secret and every contact detail removed, since a message can quote what it failed on (a JSON parse error quotes
 * the text, a refused header its value), and its stack frames, which name only code.
 */
export function logRunFailure(runId: string, err: unknown): void {
  if (err instanceof Error) {
    const head = String(err);
    const frames = err.stack?.startsWith(head) ? err.stack.slice(head.length) : "";
    console.error(`live run ${runId} failed: ${scrubbed(head)}${withoutSecrets(frames)}`);
  } else {
    console.error(`live run ${runId} failed: a thrown ${typeof err}, not an Error`);
  }
}

/**
 * Logs on the server why a run ended without one paid call, by run id, on one line: each model call that failed,
 * with its model, the core's reason and the service's answer, scrubbed since that answer is outside text.
 */
export function logNotStarted(runId: string, failures: ModelFailure[]): void {
  const each = failures.map((f) => `${scrubbed(f.model)}: ${scrubbed(f.reason)}${f.body === "" ? "" : ` ${JSON.stringify(scrubbed(f.body))}`}`);
  console.error(`live run ${runId} could not start: ${each.length === 0 ? "no model call failed" : each.join("; ")}`);
}

/** Runs this process could not end, each with the attempt that ends it. */
const unfinished = new Map<string, () => Promise<void>>();

/**
 * Ends a running question and sets its final house spend, in one transaction, so a run never looks finished with
 * its spend missing. `then` runs after, only for the call that ended it, so two readers retrying the same end start
 * its follow-up once; its failure is logged. When the transaction fails, the run stays running and the attempt is
 * kept: `retryEnd` makes it again the next time anyone reads the run. Should this process die first, the run is
 * ended as one whose process died.
 */
export async function endRun(runId: string, outcome: Outcome, rows: SpendRow[], then: () => Promise<void>): Promise<void> {
  let ended: boolean;
  try {
    ended = await db().transaction(async (tx) => {
      await writeSpend(tx, runId, rows);
      return finishRun(runId, outcome, tx);
    });
  } catch (err) {
    logWriteFailure(runId, "end", err);
    unfinished.set(runId, () => endRun(runId, outcome, rows, then));
    return;
  }
  unfinished.delete(runId);
  if (ended) await then().catch((err: unknown) => logWriteFailure(runId, "give-back", err));
}

/** Tries again to end every run this process could not end, so none keeps a place among the runs in flight while nobody reads it. */
export async function retryEnds(): Promise<void> {
  for (const attempt of [...unfinished.values()]) await attempt();
}

/** Tries again to end a run this process could not end; true when there was one to try. */
export async function retryEnd(runId: string): Promise<boolean> {
  const attempt = unfinished.get(runId);
  if (attempt === undefined) return false;
  await attempt();
  return true;
}
