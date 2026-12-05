import type { FetchFn } from "./anyapi.ts";
import { ANYAPI_BASE_URL, ENDPOINTS, type Endpoint } from "./endpoints.ts";

export type PriceTable = Record<Endpoint, number>;

interface PublishedApi {
  lanes?: { source?: { id?: string }; pricing?: { maxUsd?: number } }[];
}

/**
 * Reads each endpoint's published price for its pinned source and returns those prices: they are what each
 * call reserves, whatever the table says. Throws when the catalog does not answer for an endpoint or does not
 * publish its pinned source, because then a call's cost is unknown.
 */
export async function readPublishedPrices(key: string, fetchFn: FetchFn = fetch): Promise<PriceTable> {
  const problems: string[] = [];
  const prices = {} as PriceTable;
  for (const endpoint of Object.keys(ENDPOINTS) as Endpoint[]) {
    const { source } = ENDPOINTS[endpoint];
    const res = await fetchFn(`${ANYAPI_BASE_URL}/v1/apis/${endpoint}`, {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!res.ok) {
      problems.push(`${endpoint}: catalog answered HTTP ${res.status}`);
      continue;
    }
    const api = (await res.json()) as PublishedApi;
    const published = api.lanes?.find((l) => l.source?.id === source)?.pricing?.maxUsd;
    if (typeof published === "number") prices[endpoint] = published;
    else problems.push(`${endpoint}: source ${source} is not published`);
  }
  if (problems.length > 0) throw new Error(`Published prices could not be read:\n${problems.join("\n")}`);
  return prices;
}

/** The table itself, for tests and offline re-scoring. */
export function tablePrices(): PriceTable {
  return Object.fromEntries(Object.entries(ENDPOINTS).map(([e, spec]) => [e, spec.priceUsd])) as PriceTable;
}
