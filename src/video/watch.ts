import type { Spender } from "../budget.ts";
import type { Observation } from "../evidence.ts";
import { MODEL_MAX_TOKENS, MODEL_TIMEOUT_MS } from "../limits.ts";
import type { ChatModel, ChatRequest, ContentPart } from "../llm.ts";
import { callModel } from "../modelCall.ts";
import { GEMINI_VIDEO_TOKENS_PER_SECOND, MUSE_VIDEO_TOKENS_PER_SECOND, videoBoundUsd, type ModelPrices } from "../modelCost.ts";

export const WATCH_PROMPT = `Watch this TikTok video. Report only what you can see or hear. Reply with valid JSON only:
{"observations":[{"at":"0:00-0:03","what":"..."}],"on_screen_text":[{"at":"0:01","what":"exact text"}],
"looked_at":"what you watched and listened to","hypothesis":"why this video may have done well, as a guess"}
Observations are concise facts with timestamps (group continuous scenes); keep guesses only in "hypothesis". For on_screen_text, quote key titles, overlays, product names, and calls to action; do not list every rolling subtitle phrase line by line.`;

export interface WatchOutput {
  model: string;
  /** Why the first watcher did not answer, when the second one did; null when the first did. */
  fallbackReason: string | null;
  observations: Observation[];
  onScreenText: Observation[];
  lookedAt: string;
  hypothesis: string;
}

export interface WatchInput {
  llm: ChatModel;
  budget: Spender;
  prices: ModelPrices;
  /** Makes the 360p copy both models watch. */
  downscale: () => Promise<Uint8Array | null>;
  seconds: number;
  /** `primary` (Gemini) watches first; `fallback` (Muse) watches the same copy when Gemini does not answer. */
  models: { primary: string; fallback: string };
}

/**
 * Gemini on the downscaled copy first, sent as an `image_url` part, the only shape the marketplace
 * accepts video in for it (decided 2026-12-06). Muse on the same copy, sent as a `video_url` part, only
 * when Gemini errors, passes the model-call timeout or answers with something unreadable; with no
 * downscaled copy neither model watches. Both are asked for a JSON object and held at the agent's
 * output limit. The video model necessarily sees and hears the video; what it writes is cleaned
 * by the caller before it is stored, shown or passed on.
 */
export async function watchVideo(input: WatchInput): Promise<WatchOutput | { error: string }> {
  const small = await input.downscale().catch(() => null);
  if (!small) return { error: "no downscaled copy for the video model" };
  const errors: string[] = [];
  const url = dataUrl(small);
  const first = { timeoutMs: MODEL_TIMEOUT_MS, maxTokens: MODEL_MAX_TOKENS, heldTokens: MODEL_MAX_TOKENS, tokensPerSecond: GEMINI_VIDEO_TOKENS_PER_SECOND };
  const out = await ask(input, input.models.primary, { type: "image_url", image_url: { url } }, first, errors);
  if (out) return { ...out, fallbackReason: null };
  const second = { timeoutMs: MODEL_TIMEOUT_MS, maxTokens: MODEL_MAX_TOKENS, heldTokens: MODEL_MAX_TOKENS, tokensPerSecond: MUSE_VIDEO_TOKENS_PER_SECOND };
  const fallback = await ask(input, input.models.fallback, { type: "video_url", video_url: { url } }, second, errors);
  return fallback ? { ...fallback, fallbackReason: errors.join(" | ") } : { error: errors.join(" | ") };
}

function dataUrl(bytes: Uint8Array): string {
  return `data:video/mp4;base64,${Buffer.from(bytes).toString("base64")}`;
}

interface CallShape {
  timeoutMs: number;
  maxTokens: number;
  /** Output tokens held against the budget before the call runs. */
  heldTokens: number;
  tokensPerSecond: number;
}

/**
 * A reply billed no more input tokens than a third of the prompt's bytes was given no video tokens: the
 * model did not receive the video. The earlier GLM fallback did this on 3 of 11 calls on 2026-11-21 (119
 * input tokens for a 402-byte prompt, the prompt alone) and still answered, once with "No video content
 * was accessible" as an observation. A third of the bytes sits above that prompt-only rate and below
 * the prompt plus even 1 s of Gemini video (99 tokens/s measured, `GEMINI_VIDEO_TOKENS_PER_SECOND`);
 * the full byte count would refuse a 3 to 4 s clip Gemini did watch.
 */
function sawNoVideo(promptTokens: number | null | undefined): boolean {
  return typeof promptTokens === "number" && promptTokens <= Math.ceil(Buffer.byteLength(WATCH_PROMPT) / 3);
}

async function ask(input: WatchInput, model: string, part: ContentPart, shape: CallShape, errors: string[]): Promise<Omit<WatchOutput, "fallbackReason"> | null> {
  const request: ChatRequest = {
    models: [model],
    messages: [{ role: "user", content: [{ type: "text", text: WATCH_PROMPT }, part] }],
    maxTokens: shape.maxTokens,
    timeoutMs: shape.timeoutMs,
    json: true,
  };
  const bound = (m: string): number => videoBoundUsd(input.prices, m, Buffer.byteLength(WATCH_PROMPT), input.seconds, shape.heldTokens, shape.tokensPerSecond);
  try {
    const res = await callModel(input.llm, input.budget, request, bound);
    if (sawNoVideo(res.promptTokens)) {
      errors.push(`${model}: did not receive the video`);
      return null;
    }
    const parsed = parseWatch(res.content);
    if (!parsed) errors.push(`${model}: reply was not the JSON asked for`);
    return parsed && { model, ...parsed };
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
    return null;
  }
}

function observations(value: unknown): Observation[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((o): o is Record<string, unknown> => typeof o === "object" && o !== null)
    .map((o) => ({ at: String(o.at ?? ""), what: String(o.what ?? o.text ?? "") }))
    .filter((o) => o.what);
}

/** Reads the JSON object out of a model reply, tolerating code fences or text around it. */
export function parseWatch(content: string): Omit<WatchOutput, "model" | "fallbackReason"> | null {
  const start = content.indexOf("{");
  const end = content.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const raw = JSON.parse(content.slice(start, end + 1)) as Record<string, unknown>;
    const obs = observations(raw.observations);
    if (obs.length === 0) return null;
    return {
      observations: obs,
      onScreenText: observations(raw.on_screen_text),
      lookedAt: String(raw.looked_at ?? ""),
      hypothesis: String(raw.hypothesis ?? ""),
    };
  } catch {
    return null;
  }
}
