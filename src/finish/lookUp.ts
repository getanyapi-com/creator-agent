import type { EvidenceStore } from "../evidence.ts";
import { readProfile } from "../tools/inspectCreator.ts";
import type { ProfileAttempt, ToolContext, ToolResult } from "../tools/context.ts";
import { runTraced } from "../tools/traced.ts";
import type { TraceToolCall } from "../trace.ts";
import type { FinishArgs } from "./parse.ts";

/** The step's name in the trace; the model is never offered it. */
export const LOOK_UP = "look_up_profiles";

const HANDLE = /^[a-z0-9._]{2,24}$/;

/**
 * The creators a finish lists or names as close whose profile was never fetched or tried this run,
 * among those whose cited video is theirs (any other fails validation and can never be shown).
 */
export function handlesToLookUp(store: EvidenceStore, attempts: Map<string, ProfileAttempt>, args: FinishArgs): string[] {
  const named = [...args.creators, ...args.closeNamed].filter((c) => HANDLE.test(c.handle) && store.getVideo(c.proof_video_id)?.author === c.handle);
  return [...new Set(named.map((c) => c.handle))].filter((h) => !store.getCreator(h) && !attempts.has(h));
}

/**
 * Fetches `tiktok.profile` for each handle in parallel, each an ordinary budgeted data call, so the
 * follower checks are decided on counts. Each attempt is remembered whatever its outcome.
 */
export function lookUpProfiles(ctx: ToolContext, handles: string[], startedMs: number): Promise<TraceToolCall> {
  return runTraced(ctx, LOOK_UP, JSON.stringify({ handles }), startedMs, async (stepCtx): Promise<ToolResult> => {
    await Promise.all(handles.map((h) => readProfile(stepCtx, h)));
    const profiles = Object.fromEntries(handles.map((h) => [h, ctx.profileAttempts.get(h) ?? "failed"]));
    const outcomes = Object.values(profiles);
    const read = outcomes.filter((o) => o === "fetched").length;
    if (read > 0) return { profiles, read };
    return outcomes.every((o) => o === "refused") ? { profiles, read, refused: true } : { profiles, read, error: "no profile could be read" };
  });
}
