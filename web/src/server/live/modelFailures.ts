import type { ChatModel } from "../../../../src/llm.ts";
import type { Services } from "../../../../src/index.ts";

/** One model call of a run that failed: the model, and what failed, in words that hold no text from outside. */
export interface ModelFailure {
  model: string;
  reason: string;
}

/**
 * A refused call's reason as the core writes it, `HTTP <status> <code>`, its code kept only when made of ASCII
 * letters, digits, `_`, `-` and `.`: such a string has nothing to decode, so removing secrets and contacts from it holds.
 */
const REFUSED = /^HTTP \d+(?: [A-Za-z0-9_.-]+)?$/;

/**
 * Why a model call failed, fit for the server log: its status and safe error code, never the service's text. A call
 * with no HTTP answer may have been billed, so its run never ends as could-not-start; it is named only by that kind.
 */
function failureReason(err: unknown): string {
  const message = err instanceof Error ? err.message : "";
  return REFUSED.test(message) ? message : "no HTTP answer";
}

/**
 * The same services, with every model call that fails kept for the server log. The core turns a failed call into a
 * failed step and returns normally, so without this a run that every model refused would leave no trace of why.
 */
export function watchModelFailures(services: Services): { services: Services; failures: ModelFailure[] } {
  const failures: ModelFailure[] = [];
  const llm: ChatModel = {
    complete: (model, request) =>
      services.llm.complete(model, request).catch((err: unknown) => {
        failures.push({ model, reason: failureReason(err) });
        throw err;
      }),
  };
  return { services: { ...services, llm }, failures };
}
