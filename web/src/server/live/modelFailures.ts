import { ModelCallError, type ChatModel } from "../../../../src/llm.ts";
import type { Services } from "../../../../src/index.ts";

/** One model call of a run that failed: the model, the core's reason (an HTTP status and error code, or why nothing answered) and the service's answer. */
export interface ModelFailure {
  model: string;
  reason: string;
  body: string;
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
        failures.push({ model, reason: err instanceof Error ? err.message : String(err), body: err instanceof ModelCallError ? err.body : "" });
        throw err;
      }),
  };
  return { services: { ...services, llm }, failures };
}
