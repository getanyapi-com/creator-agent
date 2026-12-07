import type { VideoRow } from "../evidence.ts";
import { cleanText, wrapData } from "../untrusted.ts";
import type { Args } from "./args.ts";
import { callError, type ToolContext, type ToolResult } from "./context.ts";
import { resolveVideo } from "./resolveVideo.ts";

/** Longest tool text shown to the model, the cap the loop proof used (`loop.py`, 6000). */
export const TOOL_TEXT_CHARS = 6000;

/** The spoken text a transcript response holds: `tiktok.video_transcript`'s `transcript`, `instagram.media_transcript`'s first `transcripts[].text`. */
function spokenIn(video: VideoRow, data: Record<string, unknown> | null): string {
  if (video.platform !== "instagram") return typeof data?.transcript === "string" ? data.transcript : "";
  const first: unknown = Array.isArray(data?.transcripts) ? data.transcripts[0] : undefined;
  const text = typeof first === "object" && first !== null ? (first as Record<string, unknown>).text : undefined;
  return typeof text === "string" ? text : "";
}

/** What is said in one video, from its network's transcript endpoint: the spoken text, or "no captions". */
export async function readTranscript(ctx: ToolContext, args: Args): Promise<ToolResult> {
  const resolved = await resolveVideo(ctx, args);
  if (!resolved.ok) return callError(ctx, resolved.failure);
  const video = resolved.video;
  if (video.kind === "photo") return { video: video.id, error: "photo slideshows have no spoken captions; use inspect_video to read the slides" };
  const cached = ctx.store.getTranscript(video.id);
  let text = cached ? cached.text : null;
  if (!cached) {
    const endpoint = video.platform === "instagram" ? "instagram.media_transcript" : "tiktok.video_transcript";
    const res = await ctx.anyapi.run(endpoint, { url: video.url });
    if (!res.ok) return callError(ctx, res, { video: video.id });
    text = cleanText(spokenIn(video, res.data), Infinity, (found) => ctx.contacts.add(video.author, found, "transcript", video.platform)) || null;
    ctx.store.putTranscript({ videoId: video.id, text });
  }
  return {
    evidence_id: `t:${video.id}`,
    video: video.id,
    creator: `@${video.author}`,
    transcript: text ? wrapData(cleanText(text, TOOL_TEXT_CHARS, () => undefined)) : "no captions",
  };
}
