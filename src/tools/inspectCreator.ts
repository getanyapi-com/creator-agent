import type { RunOptions, RunResult } from "../anyapi.ts";
import type { CreatorRow, VideoRow } from "../evidence.ts";
import { listRows, toCreatorRow, toVideoRow } from "../ingest.ts";
import { instagramListRows, toInstagramCreatorRow, toInstagramReelRow } from "../ingestInstagram.ts";
import { creatorFigures, daysAgo } from "../metrics.ts";
import { checkLabel } from "../finish/checks.ts";
import { withinCloseBound } from "../finish/close.ts";
import { creatorRef } from "../finish/evidenceRef.ts";
import { creatorKey, type Platform } from "../platform.ts";
import { cleanText, wrapData } from "../untrusted.ts";
import { handleArg, platformArg, type Args } from "./args.ts";
import { callError, type ToolContext, type ToolResult } from "./context.ts";
import { followerMisses, hasFollowerCheck, toolChecks } from "./toolChecks.ts";

/** Bio length shown to the model, as in the loop proof (`loop.py`, 140). */
export const BIO_CHARS = 140;
const CAPTION_CHARS = 120;

/** What a ruled-out creator who misses only one of the question's limits may still be (close matches, 2026-11-22). */
export const CLOSE_HINT =
  "outside only this one of the question's limits, and near enough to it (at most twice an upper limit, at least half a lower one): if a video of theirs you already saw is on the question's topic and meets its other limits, you may name them in finish's close list at no cost";

type Profile = { ok: true; creator: CreatorRow } | { ok: false; result: ToolResult };

/**
 * The creator's profile on its network: the one already read this run or an earlier turn of the thread (by an
 * inspection or a finish's lookup), or `tiktok.profile` / `instagram.profile`, its attempt remembered under the
 * creator's key. A creator whose profile is read either way is one this turn touched.
 */
export async function readProfile(ctx: ToolContext, handle: string, platform: Platform, options?: RunOptions): Promise<Profile> {
  const key = creatorKey(platform, handle);
  const known = ctx.store.getCreator(handle, platform);
  if (known) {
    ctx.touchedCreators.add(key);
    return { ok: true, creator: known };
  }
  const profile = await ctx.anyapi.run(platform === "tiktok" ? "tiktok.profile" : "instagram.profile", { handle }, undefined, options);
  if (!profile.ok) {
    ctx.profileAttempts.set(key, profile.refused ? "refused" : "failed");
    return { ok: false, result: callError(ctx, profile, { handle, platform }) };
  }
  const read = platform === "tiktok" ? toCreatorRow : toInstagramCreatorRow;
  const creator = profile.data ? read(profile.data, handle, ctx.contacts, []) : null;
  ctx.profileAttempts.set(key, creator ? "fetched" : "not_found");
  if (!creator) return { ok: false, result: { handle, platform, error: "creator not found" } };
  ctx.store.putCreator(creator);
  ctx.touchedCreators.add(key);
  return { ok: true, creator };
}

/** Whether a creator's recent posts were listed already, none or some; a row saved before `postsSampled` says so by its ids. */
const postsListed = (c: CreatorRow): boolean => c.postsSampled === true || c.sampledVideoIds.length > 0;

/** The ids of a creator's recent posts the response lists, stored as evidence; an Instagram reel's file link kept for this run. */
function storePosts(ctx: ToolContext, creator: CreatorRow, platform: Platform, data: Extract<RunResult, { ok: true }>["data"]): string[] {
  const rows: VideoRow[] =
    platform === "tiktok"
      ? listRows(data).flatMap((raw) => toVideoRow(raw, null, ctx.contacts) ?? [])
      : instagramListRows(data).flatMap((raw) => {
          const reel = toInstagramReelRow(raw, null, ctx.contacts);
          if (reel?.videoUrl) ctx.videoUrls.set(reel.row.id, reel.videoUrl);
          return reel ? [reel.row] : [];
        });
  return rows.filter((row) => row.author === creator.handle).map((row) => ctx.store.putVideo(row).id);
}

/**
 * One creator: `tiktok.profile` first, then `tiktok.profile_videos` only when the profile does not
 * already rule the creator out on a follower check: the question's own (F1) or one the model assumes (round 4, D1).
 * A creator ruled out is returned as such, with the follower count as evidence. With no follower
 * check the two calls run together, as before; a profile already read this run is not bought again.
 */
export async function inspectCreator(ctx: ToolContext, args: Args): Promise<ToolResult> {
  const platform = platformArg(args, ctx.allowedPlatforms);
  const handle = handleArg(args, platform);
  const { checks, ignored } = toolChecks(ctx, args);
  ctx.lookedFor.add(creatorKey(platform, handle));
  const sizeFirst = hasFollowerCheck(checks);
  const postsEndpoint = platform === "tiktok" ? "tiktok.profile_videos" : "instagram.user_reels";
  const postsCall = sizeFirst || ctx.store.getCreator(handle, platform) ? null : ctx.anyapi.run(postsEndpoint, { handle });
  const profile = await readProfile(ctx, handle, platform);
  if (!profile.ok) return profile.result;
  const misses = followerMisses(profile.creator.followers, checks);
  if (misses.length) {
    const asked = misses.filter((c) => c.from === "question");
    const close = asked.length === 1 && asked[0] !== undefined && withinCloseBound(asked[0], profile.creator.followers);
    return {
      evidence_id: creatorRef(platform, profile.creator.handle),
      platform,
      handle: profile.creator.handle,
      followers: profile.creator.followers,
      has_public_email: profile.creator.hasPublicEmail,
      ruled_out: `outside the follower checks (${misses.map(checkLabel).join("; ")}); its posts were not bought`,
      ...(close ? { close_match: CLOSE_HINT } : {}),
    };
  }
  let creator = profile.creator;
  let postListError: string | undefined;
  if (!postsListed(creator)) {
    const posts = await (postsCall ?? ctx.anyapi.run(postsEndpoint, { handle }));
    if (posts.ok) {
      creator = { ...creator, sampledVideoIds: storePosts(ctx, creator, platform, posts.data), postsSampled: true };
      ctx.store.putCreator(creator);
    } else {
      postListError = posts.error;
    }
  }
  return { ...summary(ctx, creator), post_list_error: postListError, checks_ignored: ignored.length ? ignored : undefined };
}

function summary(ctx: ToolContext, creator: CreatorRow): ToolResult {
  const f = creatorFigures(ctx.store, creator);
  const platform = creator.platform ?? "tiktok";
  return {
    evidence_id: creatorRef(platform, creator.handle),
    platform,
    handle: creator.handle,
    followers: f.followers,
    bio: wrapData(cleanText(creator.bio, BIO_CHARS, () => undefined)),
    has_public_email: creator.hasPublicEmail,
    posts_sampled: f.postsSampled,
    usual_views: f.usualViews,
    best_recent_post: f.best && {
      id: f.best.id,
      views: f.best.views,
      days_ago: daysAgo(f.best.createdUtc, ctx.nowSec),
      caption: wrapData(cleanText(f.best.caption, CAPTION_CHARS, () => undefined)),
    },
    posts_per_week: f.postsPerWeek,
    share_of_recent_posts_with_paid_label: f.paidShare,
  };
}
