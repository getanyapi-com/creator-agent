import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { FetchFn } from "../anyapi.ts";
import type { Spender } from "../budget.ts";
import { MODEL_MAX_TOKENS, MODEL_TIMEOUT_MS } from "../limits.ts";
import type { ChatModel, ChatRequest, ContentPart } from "../llm.ts";
import { callModel } from "../modelCall.ts";
import { slideBoundUsd, type ModelPrices } from "../modelCost.ts";
import { DOWNLOAD_TIMEOUT_MS, fetchVideoFile } from "./fetchVideo.ts";
import { parseWatch, type WatchOutput } from "./watch.ts";

const run = promisify(execFile);

/** Slides a watch reads: the first five and the last, where a slideshow's hook and its call to action sit. */
export const MAX_WATCH_SLIDES = 6;
/** Largest slide file fetched, and most bytes fetched for one slideshow in all. */
export const SLIDE_MAX_BYTES = 10_000_000;
const SLIDES_MAX_BYTES = 30_000_000;

export const SLIDE_WATCH_PROMPT = `These images are the slides of one TikTok photo slideshow, in order. Report only what you can see. Reply with valid JSON only:
{"observations":[{"at":"slide 1","what":"..."}],"on_screen_text":[{"at":"slide 1","what":"exact text"}],
"looked_at":"what you looked at","hypothesis":"why this slideshow may have done well, as a guess"}
Observations are concise facts per slide; keep guesses only in "hypothesis". For on_screen_text, quote titles, overlays, product or app names and calls to action.`;

/** The slides a watch reads, in order: all of a short slideshow, else the first five and the last. */
export function selectSlides(urls: string[]): string[] {
  return urls.length > MAX_WATCH_SLIDES ? [...urls.slice(0, MAX_WATCH_SLIDES - 1), ...urls.slice(-1)] : urls;
}

/**
 * One slide as a JPEG at most 720 px wide, decoded by ffmpeg from a file (TikTok serves HEIC behind a .jpeg
 * name, and a HEIC may need its reader to seek); null when the bytes are not an image (an error page).
 */
export async function normalizeSlide(bytes: Uint8Array): Promise<Uint8Array | null> {
  const dir = await mkdtemp(join(tmpdir(), "creator-agent-slide-"));
  try {
    const input = join(dir, "in");
    const output = join(dir, "out.jpg");
    await writeFile(input, bytes);
    const args = ["-y", "-loglevel", "error", "-i", input, "-vf", "scale='min(720,iw)':-2", "-frames:v", "1", "-f", "image2", "-vcodec", "mjpeg", "-q:v", "6", output];
    await run("ffmpeg", args, { timeout: DOWNLOAD_TIMEOUT_MS });
    const jpeg = new Uint8Array(await readFile(output));
    return jpeg[0] === 0xff && jpeg[1] === 0xd8 ? jpeg : null;
  } catch {
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export type Slides = { ok: true; images: Uint8Array[] } | { ok: false; error: string };

/**
 * Fetches the chosen slides from TikTok's media hosts only, following redirects only to them (as a video file
 * is fetched), each up to `SLIDE_MAX_BYTES` and all up to `SLIDES_MAX_BYTES`, and keeps those that decode as
 * images. A slide that fails is skipped; with none left there is nothing to watch.
 */
export async function fetchSlides(urls: string[], fetchFn: FetchFn = fetch): Promise<Slides> {
  const images: Uint8Array[] = [];
  const errors: string[] = [];
  let total = 0;
  for (const url of urls) {
    const room = Math.min(SLIDE_MAX_BYTES, SLIDES_MAX_BYTES - total);
    if (room <= 0) break;
    const file = await fetchVideoFile(url, fetchFn, room);
    if (!file.ok) {
      errors.push(file.error);
      continue;
    }
    total += file.bytes.byteLength;
    const jpeg = await normalizeSlide(file.bytes);
    if (jpeg) images.push(jpeg);
    else errors.push("a slide was not an image");
  }
  return images.length ? { ok: true, images } : { ok: false, error: errors[0] ?? "the slideshow has no slides" };
}

export interface SlideWatchInput {
  llm: ChatModel;
  budget: Spender;
  prices: ModelPrices;
  images: Uint8Array[];
  /** `primary` (Gemini) reads the slides first; `fallback` (Muse) the same slides when Gemini does not answer. */
  models: { primary: string; fallback: string };
}

/**
 * A reply billed no more input tokens than a third of the prompt's bytes was given no slides: the rule the video
 * watch uses (`watch.ts`), on this prompt. One slide alone bills over a thousand tokens.
 */
function sawNoSlides(promptTokens: number | null | undefined): boolean {
  return typeof promptTokens === "number" && promptTokens <= Math.ceil(Buffer.byteLength(SLIDE_WATCH_PROMPT) / 3);
}

async function ask(input: SlideWatchInput, model: string, errors: string[]): Promise<Omit<WatchOutput, "fallbackReason"> | null> {
  const parts: ContentPart[] = input.images.map((img) => ({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${Buffer.from(img).toString("base64")}` } }));
  const request: ChatRequest = {
    models: [model],
    messages: [{ role: "user", content: [{ type: "text", text: SLIDE_WATCH_PROMPT }, ...parts] }],
    maxTokens: MODEL_MAX_TOKENS,
    timeoutMs: MODEL_TIMEOUT_MS,
    json: true,
  };
  try {
    const res = await callModel(input.llm, input.budget, request, (m) => slideBoundUsd(input.prices, m, SLIDE_WATCH_PROMPT, input.images.length, MODEL_MAX_TOKENS));
    if (sawNoSlides(res.promptTokens)) {
      errors.push(`${model}: did not receive the slides`);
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

/**
 * Has a video model read a slideshow's slides, sent as JPEG `image_url` parts: Gemini first, Muse only when Gemini
 * errors, passes the model-call timeout or answers with something unreadable. What it writes is cleaned by the
 * caller before it is stored, shown or passed on.
 */
export async function watchSlides(input: SlideWatchInput): Promise<WatchOutput | { error: string }> {
  const errors: string[] = [];
  const out = await ask(input, input.models.primary, errors);
  if (out) return { ...out, fallbackReason: null };
  const fallback = await ask(input, input.models.fallback, errors);
  return fallback ? { ...fallback, fallbackReason: errors.join(" | ") } : { error: errors.join(" | ") };
}
