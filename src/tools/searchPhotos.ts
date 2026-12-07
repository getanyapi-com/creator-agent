import { photoListRows, toPhotoPostRow } from "../ingest.ts";
import { queryArg, type Args } from "./args.ts";
import { callError, type ToolContext, type ToolResult } from "./context.ts";
import { nextCursor, showRows } from "./searchRows.ts";

/**
 * One page of TikTok photo slideshows for a phrase (`tiktok.search_photos`), each slideshow's slide links kept for
 * this run so inspect_video can read its slides with no other call. Asking the same search again fetches its next
 * page; rows are left out and shown as a video search's are.
 */
export async function searchPhotos(ctx: ToolContext, args: Args): Promise<ToolResult> {
  if (!ctx.allowedPlatforms.has("tiktok")) return { error: "TikTok is not part of this question, and photo slideshows are TikTok's only" };
  const query = queryArg(args);
  const key = query.toLowerCase();
  const cursor = ctx.photoCursors.get(key);
  if (cursor === null) return { query, error: "no more pages for this search" };
  const input: Args = cursor ? { query, cursor } : { query };
  const res = await ctx.anyapi.run("tiktok.search_photos", input);
  if (!res.ok) return callError(ctx, res, { query });
  ctx.photoCursors.set(key, nextCursor(res.data));
  const rows = photoListRows(res.data).flatMap((raw) => {
    const post = toPhotoPostRow(raw, query, ctx.contacts);
    if (!post) return [];
    if (post.slideUrls.length) ctx.slideUrls.set(post.row.id, post.slideUrls);
    return [post.row];
  });
  return { platform: "tiktok", query, ...showRows(ctx, rows, args), more_pages: ctx.photoCursors.get(key) !== null };
}
