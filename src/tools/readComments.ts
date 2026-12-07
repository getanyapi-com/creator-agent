import type { CommentItem, CommentsRow } from "../evidence.ts";
import { creatorRef } from "../finish/evidenceRef.ts";
import { num, rowObjects, str, type Raw } from "../ingest.ts";
import { cleanText, wrapData } from "../untrusted.ts";
import type { Args } from "./args.ts";
import { callError, type ToolContext, type ToolResult } from "./context.ts";
import { resolveVideo } from "./resolveVideo.ts";

/** Comments kept per post: the most liked first, enough to see what viewers ask without filling the request. */
export const MAX_COMMENTS = 15;
/** Longest comment kept, in characters. */
export const COMMENT_CHARS = 200;
/** Most characters of comment text kept per post, so a post's comments stay a small part of every request they enter. */
export const MAX_COMMENTS_TEXT_CHARS = 2000;

/**
 * The comments to keep from one page: cleaned of contact details, which are discarded (a commenter is not the
 * creator, so nothing they write is the creator's contact), most liked first with unknown likes last, at most
 * `MAX_COMMENTS` and `MAX_COMMENTS_TEXT_CHARS` in all.
 */
function sample(raw: Raw[]): CommentItem[] {
  const cleaned = raw
    .map((c) => ({ likes: num(c.likes), text: cleanText(str(c.text), COMMENT_CHARS, () => undefined) }))
    .filter((c) => c.text !== "")
    .sort((a, b) => (b.likes ?? -1) - (a.likes ?? -1));
  const kept: CommentItem[] = [];
  let chars = 0;
  for (const c of cleaned) {
    const length = Array.from(c.text).length;
    if (kept.length === MAX_COMMENTS || chars + length > MAX_COMMENTS_TEXT_CHARS) break;
    kept.push(c);
    chars += length;
  }
  return kept;
}

/**
 * A sample of the comments on one post (`tiktok.video_comments` or `instagram.post_comments`): what viewers ask
 * and say, cited as `c:<video id>`. A post's comments are read once a run.
 */
export async function readComments(ctx: ToolContext, args: Args): Promise<ToolResult> {
  const resolved = await resolveVideo(ctx, args);
  if (!resolved.ok) return callError(ctx, resolved.failure);
  const video = resolved.video;
  const platform = video.platform ?? "tiktok";
  let row: CommentsRow | undefined = ctx.store.getComments(video.id);
  if (!row) {
    const res = await ctx.anyapi.run(platform === "instagram" ? "instagram.post_comments" : "tiktok.video_comments", { url: video.url });
    if (!res.ok) return callError(ctx, res, { video: video.id });
    const raw = rowObjects(res.data?.comments);
    row = { videoId: video.id, sampled: raw.length, comments: sample(raw) };
    ctx.store.putComments(row);
  }
  return {
    evidence_id: `c:${video.id}`,
    video: video.id,
    creator: creatorRef(platform, video.author),
    ...(video.kind === "photo" ? { format: "photo_slideshow" } : {}),
    sampled: row.sampled,
    comments: row.comments.map((c) => ({ likes: c.likes, text: wrapData(c.text) })),
  };
}
