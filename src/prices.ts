import type { FetchFn } from "./anyapi.ts";
import { ANYAPI_BASE_URL, ENDPOINTS, type Endpoint } from "./endpoints.ts";

/** Each endpoint's price; null when an optional endpoint's lane or price is not published, so it is unavailable. */
export type PriceTable = Record<Endpoint, number | null>;

interface PublishedApi {
  lanes?: { source?: { id?: string }; pricing?: { maxUsd?: number } }[];
}

/**
 * Reads each endpoint's published price for its pinned source and returns those prices: they are what each
 * call reserves, whatever the table says. Throws when the catalog does not answer for an endpoint or does not
 * publish its pinned source, because then a call's cost is unknown; for an optional endpoint it logs one line
 * instead and prices it null, so only that endpoint is unavailable.
 */
export async function readPublishedPrices(key: string, fetchFn: FetchFn = fetch): Promise<PriceTable> {
  const problems: string[] = [];
  const prices = {} as PriceTable;
  for (const endpoint of Object.keys(ENDPOINTS) as Endpoint[]) {
    const { source } = ENDPOINTS[endpoint];
    const res = await fetchFn(`${ANYAPI_BASE_URL}/v1/apis/${endpoint}`, {
      headers: { Authorization: `Bearer ${key}` },
    });
    const api = res.ok ? ((await res.json()) as PublishedApi) : null;
    const published = api?.lanes?.find((l) => l.source?.id === source)?.pricing?.maxUsd;
    if (typeof published === "number" && Number.isFinite(published)) {
      prices[endpoint] = published;
      continue;
    }
    const problem = api ? `${endpoint}: source ${source} is not published` : `${endpoint}: catalog answered HTTP ${res.status}`;
    if (!ENDPOINTS[endpoint].optional) problems.push(problem);
    else {
      prices[endpoint] = null;
      console.warn(`${problem}; it is unavailable this run`);
    }
  }
  if (problems.length > 0) throw new Error(`Published prices could not be read:\n${problems.join("\n")}`);
  return prices;
}

/** The table itself, for tests and offline re-scoring. */
export function tablePrices(): PriceTable {
  return Object.fromEntries(Object.entries(ENDPOINTS).map(([e, spec]) => [e, spec.priceUsd])) as PriceTable;
}
