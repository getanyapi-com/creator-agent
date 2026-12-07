import type { RunOptions } from "../anyapi.ts";
import { contactKey } from "../contactStore.ts";
import type { Endpoint } from "../endpoints.ts";
import { countryNameToIso2, creatorKey, validHandleFor, type Platform } from "../platform.ts";
import { readProfile } from "../tools/inspectCreator.ts";
import type { ToolContext, ToolResult } from "../tools/context.ts";
import { runTraced } from "../tools/traced.ts";
import type { TraceToolCall } from "../trace.ts";

/** The step's name in the trace; the model is never offered it. */
export const LOOK_UP = "look_up_profiles";

/**
 * Where a creator's account says they are based, per network; optional, so a run without it looks up no
 * country. Asked only when the answer has a country limit.
 */
export const COUNTRY: Record<Platform, Endpoint> = { tiktok: "tiktok.profile_region", instagram: "instagram.account_about" };

/** A creator an answer lists or names as close, with the video it cites. */
export interface Named {
  handle: string;
  platform: Platform;
  proof_video_id: string;
}

/** A creator on its network. */
export interface Creator {
  handle: string;
  platform: Platform;
}

/** Who a lookup reads: profiles for creators with none, countries for creators never asked about when the answer has a country limit. */
export interface ToLookUp {
  profiles: Creator[];
  countries: Creator[];
}

/**
 * Among the creators named whose cited video is theirs, on their network (any other fails validation and can
 * never be shown): those whose profile was never fetched or tried this run, and, apart from that, when the
 * answer has a country limit (`needsCountry`), those whose country was never asked for and is not stored (an
 * earlier turn of the thread may have read it), profile or not. No
 * country is asked for without a country limit or when its network's endpoint is unavailable (a network the
 * question does not research is unavailable too).
 */
export function handlesToLookUp(ctx: ToolContext, named: Named[], needsCountry: boolean): ToLookUp {
  const own = (c: Named): boolean => {
    const proof = ctx.store.getVideo(c.proof_video_id);
    return validHandleFor(c.platform, c.handle) !== null && proof?.author === c.handle && (proof.platform ?? "tiktok") === c.platform;
  };
  const byKey = new Map(named.filter(own).map((c) => [creatorKey(c.platform, c.handle), { handle: c.handle, platform: c.platform }]));
  const creators = [...byKey.entries()];
  return {
    profiles: creators.filter(([k, c]) => !ctx.store.getCreator(c.handle, c.platform) && !ctx.profileAttempts.has(k)).map(([, c]) => c),
    countries: needsCountry ? creators.filter(([k, c]) => ctx.anyapi.available(COUNTRY[c.platform]) && !ctx.countryAttempts.has(k) && !ctx.store.getCountry(c.handle, c.platform)).map(([, c]) => c) : [],
  };
}

/** The two-letter code a country answer gives: TikTok's `region` code, Instagram's English `country` name; null when it gives none. */
function countryCode(platform: Platform, data: Record<string, unknown> | null): string | null {
  const raw = platform === "tiktok" ? data?.region : data?.country;
  const value = typeof raw === "string" ? raw.trim() : "";
  if (platform === "tiktok") return /^[A-Za-z]{2}$/.test(value) ? value.toUpperCase() : null;
  return countryNameToIso2(value);
}

/** The look-up checks creators the answer already lists, so it spends from the question's budget, not a network's allowance. */
const FINISH_LOOK_UP: RunOptions = { bypassAllowance: true };

async function readCountry(ctx: ToolContext, c: Creator): Promise<void> {
  const key = creatorKey(c.platform, c.handle);
  const res = await ctx.anyapi.run(COUNTRY[c.platform], { handle: c.handle }, undefined, FINISH_LOOK_UP);
  if (!res.ok) {
    ctx.countryAttempts.set(key, res.refused ? "refused" : "failed");
    return;
  }
  const country = countryCode(c.platform, res.data);
  ctx.countryAttempts.set(key, country ? "found" : "not_found");
  if (country) ctx.store.putCountry({ platform: c.platform, handle: c.handle, country });
}

/** Each creator's outcome as its attempts map remembers it, named in the trace as the record names it (a bare handle is TikTok's). */
const outcomes = <T extends string>(creators: Creator[], attempts: Map<string, T>): Record<string, T | "failed"> =>
  Object.fromEntries(creators.map((c) => [contactKey(c.handle, c.platform), attempts.get(creatorKey(c.platform, c.handle)) ?? "failed"]));

/**
 * Fetches each creator's profile and home country on its network in parallel, each an ordinary budgeted data
 * call, so follower and country limits are decided on facts. Every profile call is asked for before any country
 * call: the data client starts calls in the order they are asked for and each reserves its money as it starts
 * (`limiter`, `AnyApiClient.run`), so a country lookup never takes the money a profile read would have had.
 * Each attempt is remembered whatever its outcome.
 */
export function lookUp(ctx: ToolContext, want: ToLookUp, startedMs: number): Promise<TraceToolCall> {
  return runTraced(ctx, LOOK_UP, JSON.stringify(want), startedMs, async (stepCtx): Promise<ToolResult> => {
    const profileCalls = want.profiles.map((c) => readProfile(stepCtx, c.handle, c.platform, FINISH_LOOK_UP));
    const countryCalls = want.countries.map((c) => readCountry(stepCtx, c));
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
