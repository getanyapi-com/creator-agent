import { cleanText, wrapData } from "../untrusted.ts";
import { queryArg, type Args } from "./args.ts";
import { budgetError, type ToolContext, type ToolResult } from "./context.ts";
import { BIO_CHARS } from "./inspectCreator.ts";

type Raw = Record<string, unknown>;

const HANDLE = /^[a-z0-9._]{2,24}$/;
const COUNTRY = /^[A-Z]{2}$/;

const count = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/**
 * One account row as a hint for choosing whom to inspect. The bio is cleaned like any TikTok text and
 * a contact detail in it is dropped, not kept for Reveal; no other field of the row is read.
 */
function accountForModel(raw: Raw): ToolResult | null {
  const handle = typeof raw.handle === "string" ? raw.handle.trim().replace(/^@/, "").toLowerCase() : "";
  if (!HANDLE.test(handle)) return null;
  const country = typeof raw.region === "string" && COUNTRY.test(raw.region) ? raw.region : null;
  return {
    creator: `@${handle}`,
    followers: count(raw.followers),
    videos: count(raw.videos),
    verified: raw.verified === true,
    bio: wrapData(cleanText(typeof raw.bio === "string" ? raw.bio : null, BIO_CHARS, () => undefined)),
    country_hint: country,
  };
}

/**
 * One `tiktok.search_users` page; asking the same search again fetches its next page. Its rows are
 * hints with follower counts: they never enter the evidence, so a creator found here is still
 * inspected before it can be listed, and no limit is decided on them.
 */
export async function searchAccounts(ctx: ToolContext, args: Args): Promise<ToolResult> {
  const query = queryArg(args);
  const key = query.toLowerCase();
  const cursor = ctx.accountCursors.get(key);
  if (cursor === null) return { query, error: "no more pages for this search" };
  const res = await ctx.anyapi.run("tiktok.search_users", cursor ? { query, cursor } : { query });
  if (!res.ok) return res.refused ? budgetError(res.error) : { query, error: res.error };
  const next = res.data?.nextCursor;
  ctx.accountCursors.set(key, typeof next === "string" && next ? next : null);
  const rows = Array.isArray(res.data?.users) ? (res.data.users as unknown[]) : [];
  const accounts = rows.flatMap((r) => (typeof r === "object" && r !== null ? [accountForModel(r as Raw)] : [])).filter((a) => a !== null);
  return { query, accounts, found: accounts.length, more_pages: ctx.accountCursors.get(key) !== null };
}
