import type { FetchFn } from "./anyapi.ts";
import { ANYAPI_BASE_URL, ENDPOINTS, type Endpoint } from "./endpoints.ts";

/** Each endpoint's price; null when an optional endpoint's lane or price is not published, so it is unavailable. */
export type PriceTable = Record<Endpoint, number | null>;

interface PublishedApi {
  lanes?: { source?: { id?: string }; pricing?: { maxUsd?: number } }[];
}

/** One endpoint's published price for its pinned source, or why it could not be read. */
async function readOne(key: string, endpoint: Endpoint, fetchFn: FetchFn): Promise<{ price: number } | { problem: string }> {
  const { source } = ENDPOINTS[endpoint];
  try {
    const res = await fetchFn(`${ANYAPI_BASE_URL}/v1/apis/${endpoint}`, { headers: { Authorization: `Bearer ${key}` } });
    if (!res.ok) return { problem: `${endpoint}: catalog answered HTTP ${res.status}` };
    const api = (await res.json()) as PublishedApi;
    const published = api?.lanes?.find((l) => l.source?.id === source)?.pricing?.maxUsd;
    return typeof published === "number" && Number.isFinite(published) ? { price: published } : { problem: `${endpoint}: source ${source} is not published` };
  } catch (err) {
    return { problem: `${endpoint}: catalog could not be read (${err instanceof Error ? err.message : String(err)})` };
  }
}

/**
 * Reads each endpoint's published price for its pinned source and returns those prices: they are what each
 * call reserves, whatever the table says. Throws when the catalog does not answer for an endpoint, its answer
 * cannot be read, or it does not publish the pinned source, because then a call's cost is unknown; for an
 * optional endpoint it logs one line instead and prices it null, so only that endpoint is unavailable.
 */
export async function readPublishedPrices(key: string, fetchFn: FetchFn = fetch): Promise<PriceTable> {
  const problems: string[] = [];
  const prices = {} as PriceTable;
  for (const endpoint of Object.keys(ENDPOINTS) as Endpoint[]) {
    const read = await readOne(key, endpoint, fetchFn);
    if ("price" in read) {
      prices[endpoint] = read.price;
      continue;
    }
    const { problem } = read;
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
