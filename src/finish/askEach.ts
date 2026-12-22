import { callModel } from "../modelCall.ts";
import { modelBoundUsd } from "../modelCost.ts";
import type { ChatRequest } from "../llm.ts";
import type { Verifier } from "./verify.ts";

/**
 * How many times a closing check asks about what it has no usable answer for. In nine replays of the check on 24 saved
 * runs a reply could not be read in 10 of 216 (round 5), and each time every claim or sentence of that run was cut; asked
 * twice, one answer in the audit of 2026-12-21 still lost all 33 of its claims.
 */
export const ASK_TRIES = 3;

/** One entry of a reply: the id it answers for, and its answer, null when it cannot be used. */
export type Entry<T> = readonly [id: string, answer: T | null];

/**
 * Asks a closing check about each id, on the money held for closing, and asks again only about those its reply left out
 * or answered in no usable way, while tries remain and the budget can reserve the call; a call that fails or times out
 * is not repeated. `read` gives a reply's entries, or null when it is no list at all. A reply with an id it was not
 * asked about, or one given twice, may have every answer beside the wrong claim, so none of it is used.
 */
export async function askEach<T>(
  v: Verifier,
  ids: readonly string[],
  requestFor: (ids: ReadonlySet<string>) => ChatRequest,
  read: (content: string) => Entry<T>[] | null,
): Promise<{ answers: Map<string, T>; costUsd: number; ran: boolean }> {
  const left = new Set(ids);
  const answers = new Map<string, T>();
  let costUsd = 0;
  let ran = false;
  for (let attempt = 0; attempt < ASK_TRIES && left.size > 0; attempt += 1) {
    const request = requestFor(left);
    let content: string;
    try {
      const res = await callModel(v.llm, v.budget, request, (m) => modelBoundUsd(v.prices, m, request), { closing: true });
      costUsd += res.chargedUsd;
      content = res.content;
    } catch {
      break;
    }
    ran = true;
    const entries = read(content) ?? [];
    if (new Set(entries.map(([id]) => id)).size < entries.length || entries.some(([id]) => !left.has(id))) continue;
    for (const [id, answer] of entries) {
      if (answer === null) continue;
      answers.set(id, answer);
      left.delete(id);
    }
  }
  return { answers, costUsd, ran };
}
