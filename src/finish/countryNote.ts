import type { EvidenceStore } from "../evidence.ts";
import { countryInText } from "./checks.ts";
import type { FinishArgs } from "./parse.ts";

/**
 * What the answer's limits say about country, written by the code from what its lookups found, when
 * the answer has a country limit: how many listed creators have no known home country (nothing when
 * every one has one), and, when the limit is the question's, the code applied it to every search and a
 * search left out a row for it (`regionLeftOut`), that the searches left out videos posted elsewhere,
 * which can hide a creator based in the country.
 */
export function countrySentences(args: FinishArgs, store: EvidenceStore, regionLeftOut: boolean): string[] {
  const check = args.checks.find((c) => c.kind === "proof_region");
  if (!check) return [];
  const listed = args.creators.length;
  const unknown = args.creators.filter((c) => !store.getCountry(c.handle, c.platform)).length;
  const out: string[] = [];
  if (unknown > 0 && unknown === listed) {
    out.push(
      listed === 1
        ? "The creator listed has no known home country, so the country limit was decided on where the proof video was posted."
        : `None of the ${listed} creators listed has a known home country, so the country limit was decided on where each proof video was posted.`,
    );
  } else if (unknown > 0) {
    const one = unknown === 1;
    out.push(`${unknown} of the ${listed} creators listed ${one ? "has" : "have"} no known home country; for ${one ? "that creator" : "them"}, the country limit was decided on where the proof video was posted.`);
  }
  if (regionLeftOut && check.from === "question" && args.checksReadBy === "code") {
    out.push(`Searches left out videos posted from outside ${countryInText(String(check.value))}, so a creator based there who posted from abroad may be missing.`);
  }
  return out;
}
