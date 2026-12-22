import type { EvidenceStore } from "../evidence.ts";
import { wordFigures } from "../intake/quoteValues.ts";
import { breakoutRatio, creatorFigures, daysAgo } from "../metrics.ts";
import { creatorKey } from "../platform.ts";

/** Which numbers a text the model wrote may state: those somebody in the evidence wrote or said, and those the evidence counts. */
export interface KnownFigures {
  /** Every number in the question, the answer's limits and the evidence's texts, as a value ("40k" is 40,000). */
  stated: ReadonlySet<number>;
  /** Followers, views, days ago, times usual views and the like, for every creator and video in evidence. */
  counted: readonly number[];
}

interface Figure {
  text: string;
  value: number;
  /** Half the step it was rounded to: 50,000 for "1.2M", so 1,201,334 views may be written that way. */
  slack: number;
  money: boolean;
}

const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, billion: 1e9 };
/** A number standing alone: "570,412", "1.2M", "$250", "12x". A digit inside a name ("GPT-4o", "Gen2") is none. */
const NUMBER = /(?<![\w@#.,])([$€£]\s?)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?:\s?(thousand|million|billion|k|m|b)(?![a-z]))?(?:x|st|nd|rd|th|s)?(?![a-z0-9])/gi;

function numbersIn(text: string): Figure[] {
  return [...text.matchAll(NUMBER)].map((m) => {
    const whole = (m[2] ?? "").replaceAll(",", "");
    const scale = SCALE[(m[4] ?? "").toLowerCase()] ?? 1;
    const step = m[3] ? 10 ** -(m[3].length - 1) : 10 ** (/[1-9](0+)$/.exec(whole)?.[1]?.length ?? 0);
    return { text: m[0], value: Number(`${whole}${m[3] ?? ""}`) * scale, slack: (step * scale) / 2, money: m[1] !== undefined };
  });
}

/** The numbers a text states, in digits or words. */
export function statedIn(text: string): number[] {
  return [...numbersIn(text).map((f) => f.value), ...wordFigures(text)];
}

/** Every figure the code reads or computes from the evidence, as the answer's tiles show them. */
export function countedIn(store: EvidenceStore, nowSec: number): number[] {
  const { creators, videos } = store.snapshot();
  const usual = new Map<string, number | null>();
  const ofCreators = creators.flatMap((c) => {
    const f = creatorFigures(store, c);
    usual.set(creatorKey(c.platform ?? "tiktok", c.handle), f.usualViews);
    return [c.followers, c.likes, c.videoCount, f.usualViews, f.postsPerWeek, f.paidShare === null ? null : f.paidShare * 100];
  });
  const ofVideos = videos.flatMap((v) => [
    v.views, v.likes, v.comments, v.shares, v.saves, v.durationSeconds, daysAgo(v.createdUtc, nowSec),
    breakoutRatio(v.views, usual.get(creatorKey(v.platform ?? "tiktok", v.author)) ?? null),
  ]);
  return [...ofCreators, ...ofVideos].filter((n): n is number => n !== null);
}

/** A count, a day of the month, a year, or the base of a rate ("per 1,000 followers"): the check that reads each sentence judges these. */
function everyday(f: Figure): boolean {
  if (!Number.isInteger(f.value)) return false;
  return f.value <= 31 || f.value === 100 || f.value === 1000 || (/^20\d\d$/.test(f.text) && f.value <= 2099);
}

/**
 * The numbers in a text that nothing in the evidence holds. This only finds a number made up, estimated or added up;
 * whether one that exists is said of the right creator is for the check that reads the sentence beside the evidence.
 */
export function unknownFigures(text: string, known: KnownFigures): string[] {
  const holds = (f: Figure): boolean => known.stated.has(f.value) || (!f.money && (everyday(f) || known.counted.some((n) => Math.abs(n - f.value) <= f.slack)));
  return numbersIn(text).filter((f) => !holds(f)).map((f) => f.text.trim());
}
