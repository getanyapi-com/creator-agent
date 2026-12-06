import type { EvidenceStore } from "../evidence.ts";
import type { Platform } from "../platform.ts";
import { countryInText } from "./checks.ts";
import type { FinishArgs } from "./parse.ts";

/** The sentence for the listed creators on TikTok with no known home country, whose limit was decided on where the proof video was posted. */
function tiktokSentence(unknown: number, listed: number): string {
  if (unknown === listed) {
    return listed === 1
      ? "The creator listed has no known home country, so the country limit was decided on where the proof video was posted."
      : `None of the ${listed} creators listed has a known home country, so the country limit was decided on where each proof video was posted.`;
  }
  const one = unknown === 1;
  return `${unknown} of the ${listed} creators listed ${one ? "has" : "have"} no known home country; for ${one ? "that creator" : "them"}, the country limit was decided on where the proof video was posted.`;
}

/** The sentence for the listed creators on Instagram with no known home country: a reel never says where it was posted, so nothing else decides it. */
function instagramSentence(unknown: number, listed: number): string {
  if (unknown === listed) {
    return listed === 1
      ? "The creator listed has no known home country on Instagram, where reels do not say where they were posted, so that creator's country could not be confirmed."
      : `None of the ${listed} creators listed has a known home country on Instagram, where reels do not say where they were posted, so their country could not be confirmed.`;
  }
  const one = unknown === 1;
  return `${unknown} of the ${listed} creators listed ${one ? "has" : "have"} no known home country on Instagram, where reels do not say where they were posted, so ${one ? "that creator's" : "their"} country could not be confirmed.`;
}

/**
 * What the answer's limits say about country, written by the code from what its lookups found, when
 * the answer has a country limit: how many listed creators have no known home country on each network
 * (nothing when every one has one), and, when the limit is the question's, the code applied it to every
 * search and a search left out a row for it (`regionLeftOut`), that the searches left out videos posted
 * elsewhere, which can hide a creator based in the country.
 */
export function countrySentences(args: FinishArgs, store: EvidenceStore, regionLeftOut: boolean): string[] {
  const check = args.checks.find((c) => c.kind === "proof_region");
  if (!check) return [];
  const listed = args.creators.length;
  const unknown = (platform: Platform): number => args.creators.filter((c) => c.platform === platform && !store.getCountry(c.handle, c.platform)).length;
  const out: string[] = [];
  if (unknown("tiktok") > 0) out.push(tiktokSentence(unknown("tiktok"), listed));
  if (unknown("instagram") > 0) out.push(instagramSentence(unknown("instagram"), listed));
  if (regionLeftOut && check.from === "question" && args.checksReadBy === "code") {
    out.push(`Searches left out videos posted from outside ${countryInText(String(check.value))}, so a creator based there who posted from abroad may be missing.`);
  }
  return out;
}
