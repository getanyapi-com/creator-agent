import type { Tier } from "../answer.ts";
import type { Budget } from "../budget.ts";
import { endpointPlatform, ENDPOINTS, type Endpoint } from "../endpoints.ts";
import { FREE_IG_BUDGET_USD } from "../limits.ts";
import { formatUsd } from "../money.ts";
import type { Platform } from "../platform.ts";

export interface SearchStats {
  searches: number;
  creatorsChecked: number;
}

/** Over the endpoints a run cannot start without, so an optional one that is unavailable never counts. */
const CHEAPEST_CALL_USD = Math.min(...Object.values(ENDPOINTS).filter((e) => !e.optional).map((e) => e.priceUsd));

/** The cheapest call on one network, for whether its allowance has room for any. */
export function cheapestCallUsd(platform: Platform): number {
  return Math.min(...(Object.keys(ENDPOINTS) as Endpoint[]).filter((e) => endpointPlatform(e) === platform).map((e) => ENDPOINTS[e].priceUsd));
}

/**
 * True when the limit, not the evidence, ended the search: a call was refused or none fits any more, or
 * (`allowancesSpent`) every network the run researches has spent its own allowance.
 */
export function budgetEndedSearch(budget: Budget, allowancesSpent = false): boolean {
  return allowancesSpent || budget.refusedCalls > 0 || budget.spendableUsd < CHEAPEST_CALL_USD;
}

/** The plain-words sentence the answer carries whenever the money cut the research short (`ended`, `researchEnded`). */
export function budgetNote(tier: Tier, budget: Budget, stats: SearchStats, ended: boolean): string | null {
  if (!ended) return null;
  const work = `${stats.searches} searches and ${stats.creatorsChecked} creators checked`;
  if (tier.kind === "free") {
    const limit = budgetEndedSearch(budget) ? `${formatUsd(budget.limitUsd)} per question` : `${formatUsd(FREE_IG_BUDGET_USD)} of Instagram research per question`;
    return `Since you're on the free tier (${limit}), I stopped after ${work}; a larger budget would let me look further.`;
  }
  return `Your budget of ${formatUsd(budget.limitUsd)} ran out after ${work}; a larger budget would let me look further.`;
}
