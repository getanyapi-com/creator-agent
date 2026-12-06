import { readProfile } from "../tools/inspectCreator.ts";
import type { ToolContext, ToolResult } from "../tools/context.ts";
import { runTraced } from "../tools/traced.ts";
import type { TraceToolCall } from "../trace.ts";

/** The step's name in the trace; the model is never offered it. */
export const LOOK_UP = "look_up_profiles";

/** Where a creator's account says they are based; optional, so a run without it looks up no country. Asked only when the answer has a country limit. */
export const COUNTRY = "tiktok.profile_region";

const HANDLE = /^[a-z0-9._]{2,24}$/;
const CODE = /^[A-Za-z]{2}$/;

/** A creator an answer lists or names as close, with the video it cites. */
export interface Named {
  handle: string;
  proof_video_id: string;
}

/** Who a lookup reads: profiles for creators with none, countries for creators never asked about when the answer has a country limit. */
export interface ToLookUp {
  profiles: string[];
  countries: string[];
}

/**
 * Among the creators named whose cited video is theirs (any other fails validation and can never be
 * shown): those whose profile was never fetched or tried this run, and, apart from that, when the answer
 * has a country limit (`needsCountry`), those whose country was never asked for, profile or not. No
 * country is asked for without a country limit or when its endpoint is unavailable.
 */
export function handlesToLookUp(ctx: ToolContext, named: Named[], needsCountry: boolean): ToLookUp {
  const handles = [...new Set(named.filter((c) => HANDLE.test(c.handle) && ctx.store.getVideo(c.proof_video_id)?.author === c.handle).map((c) => c.handle))];
  return {
    profiles: handles.filter((h) => !ctx.store.getCreator(h) && !ctx.profileAttempts.has(h)),
    countries: needsCountry && ctx.anyapi.available(COUNTRY) ? handles.filter((h) => !ctx.countryAttempts.has(h)) : [],
  };
}

/** The two-letter code a `tiktok.profile_region` answer gives, or null when it gives none. */
function countryCode(data: Record<string, unknown> | null): string | null {
  const region = typeof data?.region === "string" ? data.region.trim() : "";
  return CODE.test(region) ? region.toUpperCase() : null;
}

async function readCountry(ctx: ToolContext, handle: string): Promise<void> {
  const res = await ctx.anyapi.run(COUNTRY, { handle });
  if (!res.ok) {
    ctx.countryAttempts.set(handle, res.refused ? "refused" : "failed");
    return;
  }
  const country = countryCode(res.data);
  ctx.countryAttempts.set(handle, country ? "found" : "not_found");
  if (country) ctx.store.putCountry({ handle, country });
}

/** Each handle's outcome as its attempts map remembers it. */
const outcomes = <T extends string>(handles: string[], attempts: Map<string, T>): Record<string, T | "failed"> =>
  Object.fromEntries(handles.map((h) => [h, attempts.get(h) ?? "failed"]));

/**
 * Fetches `tiktok.profile` and `tiktok.profile_region` for the handles in parallel, each an ordinary
 * budgeted data call, so follower and country limits are decided on facts. Every profile call is asked
 * for before any country call: the data client starts calls in the order they are asked for and each
 * reserves its money as it starts (`limiter`, `AnyApiClient.run`), so a country lookup never takes the
 * money a profile read would have had. Each attempt is remembered whatever its outcome.
 */
export function lookUp(ctx: ToolContext, want: ToLookUp, startedMs: number): Promise<TraceToolCall> {
  return runTraced(ctx, LOOK_UP, JSON.stringify(want), startedMs, async (stepCtx): Promise<ToolResult> => {
    const profileCalls = want.profiles.map((h) => readProfile(stepCtx, h));
    const countryCalls = want.countries.map((h) => readCountry(stepCtx, h));
    await Promise.all([...profileCalls, ...countryCalls]);
    const profiles = outcomes(want.profiles, ctx.profileAttempts);
    const countries = outcomes(want.countries, ctx.countryAttempts);
    const read = Object.values(profiles).filter((o) => o === "fetched").length;
    const found = Object.values(countries).filter((o) => o === "found").length;
    const result: ToolResult = {
      ...(want.profiles.length ? { profiles, read } : {}),
      ...(want.countries.length ? { countries, countries_found: found } : {}),
    };
    if (read > 0 || found > 0) return result;
    const all = [...Object.values(profiles), ...Object.values(countries)];
    return all.every((o) => o === "refused") ? { ...result, refused: true } : { ...result, error: "nothing could be read" };
  });
}
