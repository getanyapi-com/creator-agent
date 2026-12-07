import type { ChatRequest } from "./llm.ts";

/** List price per token, as the marketplace's `/models` endpoint publishes it. */
export interface ModelPrice {
  promptUsd: number;
  completionUsd: number;
}

export type ModelPrices = Record<string, ModelPrice>;

/**
 * The `/min60` floor admits only sellers at a discount of 60% or more, so a call bills at most 40% of
 * list. Measured on 2026-11-20: glm-5.3-flash billed 5.5% of list.
 */
const FLOOR_SHARE_OF_LIST = 0.4;

function priceOf(prices: ModelPrices, model: string): ModelPrice {
  const price = prices[model];
  if (!price) throw new Error(`no list price for model ${model}`);
  return price;
}

function boundUsd(price: ModelPrice, promptTokens: number, completionTokens: number): number {
  return FLOOR_SHARE_OF_LIST * (promptTokens * price.promptUsd + completionTokens * price.completionUsd);
}

/** The most a text call with this many request bytes and this output limit can bill on one model. */
export function textBoundUsd(prices: ModelPrices, model: string, requestBytes: number, maxTokens: number): number {
  return boundUsd(priceOf(prices, model), requestBytes, maxTokens);
}

/** The bytes of a text request: every byte is counted as a prompt token (a token is at least one byte). */
function requestBytes(request: Pick<ChatRequest, "messages" | "tools">): number {
  return Buffer.byteLength(JSON.stringify({ messages: request.messages, tools: request.tools ?? [] }));
}

/** The most one text call on one model can bill, known before it runs: every byte a token, every output token used. */
export function modelBoundUsd(prices: ModelPrices, model: string, request: Pick<ChatRequest, "messages" | "tools" | "maxTokens">): number {
  return boundUsd(priceOf(prices, model), requestBytes(request), request.maxTokens);
}

/** The same bound for the dearest model in a list, for holding money back before a request exists. */
export function callBoundUsd(prices: ModelPrices, request: Pick<ChatRequest, "models" | "messages" | "tools" | "maxTokens">): number {
  return Math.max(0, ...request.models.map((m) => modelBoundUsd(prices, m, request)));
}

/** What one more chunk of request text can add to a call's bound, for the dearest model in the list. */
export function bytesBoundUsd(prices: ModelPrices, models: string[], bytes: number): number {
  return Math.max(0, ...models.map((m) => FLOOR_SHARE_OF_LIST * bytes * (prices[m]?.promptUsd ?? 0)));
}

/**
 * Video and audio tokens billed per second of the downscaled copy, by watcher; the highest measured is
 * each one's allowance. Gemini, measured on 2026-12-06 (3 videos, 10 to 157 s): 91.9 to 98.2/s. Muse,
 * measured on 2026-12-06 (5 videos, 10 to 157 s): 164 to 175/s.
 */
export const GEMINI_VIDEO_TOKENS_PER_SECOND = 99;
export const MUSE_VIDEO_TOKENS_PER_SECOND = 175;
/** The shortest measured video; below it the per-second rate was not measured, so shorter ones count as this long. */
const MIN_VIDEO_SECONDS = 8;

/** The most one video call can bill, known before it runs, from the video's length, the text sent and the output held. */
export function videoBoundUsd(prices: ModelPrices, model: string, textBytes: number, seconds: number, outputTokens: number, tokensPerSecond: number): number {
  const videoTokens = tokensPerSecond * Math.max(MIN_VIDEO_SECONDS, Math.ceil(seconds));
  return boundUsd(priceOf(prices, model), textBytes + videoTokens, outputTokens);
}

/**
 * Image tokens billed per slide of a photo slideshow, each slide sent as a JPEG at most 720 px wide. Measured on
 * 2026-12-06 on three real TikTok slides: Gemini 1,103 and Muse 1,041 a slide; this allowance is above both.
 */
export const SLIDE_TOKENS_PER_IMAGE = 1200;

/** The most one slideshow call can bill, known before it runs, from the prompt, the number of slides and the output held. */
export function slideBoundUsd(prices: ModelPrices, model: string, promptText: string, slideCount: number, maxTokens: number): number {
  return boundUsd(priceOf(prices, model), Buffer.byteLength(promptText) + SLIDE_TOKENS_PER_IMAGE * slideCount, maxTokens);
}
