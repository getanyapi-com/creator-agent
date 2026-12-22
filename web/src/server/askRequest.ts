import { QUESTIONS_AT_ONCE } from "@/auth/questionQuota";
import { accountTier, WALLET_ENDED, WALLET_UNFUNDED, WALLET_UNREACHABLE } from "@/auth/tier";
import { HOUSE_CAP } from "@/auth/tierCopy";
import type { Tier } from "@/data/types";
import { config } from "@/server/config";
import type { Admission } from "@/server/live/admit";
import { readCappedText } from "@/server/readCapped";

/**
 * What a request to ask a question, a thread's first or a follow-up, sends and is answered: its question read from a
 * capped body, the tier the server grants the account, and the words for each refusal.
 */

/**
 * The largest body a question of `maxChars` characters can be: the JSON this app's ask box sends,
 * `{"question":"...","tier":"wallet"}`, with every character written in the longest form JSON allows, a pair of
 * `\uXXXX` escapes (12 bytes) for a character outside the Basic Multilingual Plane.
 */
function maxBodyBytes(maxChars: number): number {
  return JSON.stringify({ question: "", tier: "wallet" }).length + 12 * maxChars;
}

/** The fields of a JSON body; none when it is not a JSON object. */
function fieldsIn(text: string): { question?: unknown; tier?: unknown } {
  try {
    const body: unknown = JSON.parse(text);
    return typeof body === "object" && body !== null ? body : {};
  } catch {
    return {};
  }
}

const BUSY = "Too many questions are being researched right now. Try again in a few minutes.";
const AT_ONCE = `You already have ${QUESTIONS_AT_ONCE} questions being researched. Ask again when one finishes.`;
const THREAD_BUSY = "Wait for the current question to finish before asking a follow-up.";

/**
 * The question and the tier the server grants this account (`accountTier`; the dev bar's override is for looking only
 * and never reaches a run), or the answer refusing it before anything is counted or run. The tier the page showed its
 * asker comes with the question and grants nothing: it only stops one asked as private from running in public. A 409
 * means the account's wallet connection has ended and it is now free; a 402 that its wallet holds too little for one
 * question.
 */
export async function readAsk(request: Request, userId: string): Promise<{ question: string; tier: Tier } | Response> {
  const maxChars = config().MAX_QUESTION_CHARS;
  const tooLong = Response.json({ error: `Questions can be at most ${maxChars} characters.` }, { status: 400 });
  const text = await readCappedText(request, maxBodyBytes(maxChars));
  if (text === null) return tooLong;
  const { question, tier: shown } = fieldsIn(text);
  if (typeof question !== "string" || question.trim() === "") {
    return Response.json({ error: "Write a question first." }, { status: 400 });
  }
  if ([...question.trim()].length > maxChars) return tooLong;
  const tier = await accountTier(userId);
  if (tier === "unreachable") return Response.json({ error: WALLET_UNREACHABLE }, { status: 503 });
  // Asked as a private wallet question; run as free it would be public, so it is refused and counts nothing (ruled 2026-11-22).
  // The page still shows a wallet that was disconnected since, in another tab for one.
  if (tier === "ended" || (tier === "free" && shown === "wallet")) return Response.json({ error: WALLET_ENDED }, { status: 409 });
  // The wallet cannot pay for one question; refused before anything is counted or run, and the connection stays.
  if (tier === "unfunded") return Response.json({ error: WALLET_UNFUNDED }, { status: 402 });
  return { question, tier };
}

/** The answer to a question admission refused. */
export function refusalResponse(refusal: Exclude<Admission, { admitted: true }>): Response {
  switch (refusal.refused) {
    // The page words this message from `allowance`, in the reader's own clock.
    case "none-left":
      return Response.json({ error: "No questions left today.", allowance: refusal.allowance }, { status: 429 });
    case "at-once":
      return Response.json({ error: AT_ONCE }, { status: 429 });
    case "busy":
      return Response.json({ error: BUSY }, { status: 503 });
    case "house-cap":
      return Response.json({ error: HOUSE_CAP[refusal.tier] }, { status: 503 });
    case "missing":
      return Response.json({ error: "No such question." }, { status: 404 });
    case "not-asker":
      return Response.json({ error: "Only the account that asked can follow up." }, { status: 403 });
    case "thread-busy":
      return Response.json({ error: THREAD_BUSY }, { status: 409 });
    // A private wallet thread asked off the wallet would be public; refused as a new wallet question is.
    case "wallet-required":
      return Response.json({ error: WALLET_ENDED }, { status: 409 });
  }
}
