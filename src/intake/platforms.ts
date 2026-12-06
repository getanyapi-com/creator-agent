import { PLATFORMS, type Platform } from "../platform.ts";

/** Words that name TikTok. */
const TIKTOK = /\btik\s?tok(?:ers?)?\b/i;
/** Words that name Instagram; "reels" alone is Instagram Reels, except right after "TikTok" ("TikTok reels"). */
const INSTAGRAM = /\b(?:instagram(?:mers?)?|insta|ig)\b/i;
const REELS = /\breels?\b/gi;
const AFTER_TIKTOK = /tik\s?tok\s*$/i;

/** Whether the question names Instagram Reels by "reels" or "reel" not right after "TikTok". */
function namesReels(question: string): boolean {
  return [...question.matchAll(REELS)].some((m) => !AFTER_TIKTOK.test(question.slice(0, m.index)));
}

/**
 * The networks a question names in so many words: TikTok, Instagram (or Reels), both, or null when it names
 * neither ("short-form video creators"), so a run whose intake step failed still keeps to the one it names.
 */
export function detectQuestionPlatforms(question: string): Platform[] | null {
  const tiktok = TIKTOK.test(question);
  const instagram = INSTAGRAM.test(question) || namesReels(question);
  if (tiktok && instagram) return [...PLATFORMS];
  if (tiktok) return ["tiktok"];
  return instagram ? ["instagram"] : null;
}

/** A proposal of platforms from the intake reply: one network, or both; null when it is neither. */
function proposedPlatforms(raw: unknown): Platform[] | null {
  if (!Array.isArray(raw)) return null;
  const named = PLATFORMS.filter((p) => raw.includes(p));
  return named.length > 0 && named.length === new Set(raw).size ? named : null;
}

/**
 * The networks the run researches (Kevin, 2026-12-06): the ones the question names (`named`, read by
 * `detectQuestionPlatforms`) when it names any; when it names none of the words the code knows, the intake
 * reply's one network (a question in other words, "on the gram"), else both.
 */
export function questionPlatforms(named: Platform[] | null, proposed: unknown): Platform[] {
  return named ?? proposedPlatforms(proposed) ?? [...PLATFORMS];
}
