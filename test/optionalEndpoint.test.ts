import { describe, expect, it } from "vitest";
import { AnyApiClient, type FetchFn } from "../src/anyapi.ts";
import { Budget } from "../src/budget.ts";
import { ENDPOINTS, type Endpoint } from "../src/endpoints.ts";
import { readPublishedPrices, tablePrices } from "../src/prices.ts";

describe("an unpublished account search stops no question (2026-12-05 brief, item 5)", () => {
  const catalog = (missing: Endpoint): FetchFn => async (input) => {
    const endpoint = String(input).split("/v1/apis/")[1] as Endpoint;
    const lanes = endpoint === missing ? [] : [{ source: { id: ENDPOINTS[endpoint].source }, pricing: { maxUsd: ENDPOINTS[endpoint].priceUsd } }];
    return new Response(JSON.stringify({ lanes }));
  };

  it("prices it as unavailable instead of throwing, and still throws for an endpoint every run needs", async () => {
    const prices = await readPublishedPrices("k", catalog("tiktok.search_users"));
    expect(prices["tiktok.search_users"]).toBeNull();
    expect(prices["tiktok.profile"]).toBe(ENDPOINTS["tiktok.profile"].priceUsd);
    await expect(readPublishedPrices("k", catalog("tiktok.profile"))).rejects.toThrow(/tiktok\.profile/);
  });

  it("refuses a call to it before reserving money, saying the search is unavailable", async () => {
    const budget = new Budget(0.1);
    let sent = 0;
    const client = new AnyApiClient("k", budget, { ...tablePrices(), "tiktok.search_users": null }, async () => {
      sent += 1;
      return new Response("{}");
    });
    const res = await client.run("tiktok.search_users", { query: "pottery" });
    expect(res).toMatchObject({ ok: false, refused: false });
    expect(res.ok ? "" : res.error).toContain("unavailable");
    expect(sent).toBe(0);
    expect(budget.spentUsd).toBe(0);
    expect(Number.isNaN(budget.spendableUsd)).toBe(false);
    expect(client.calls).toEqual([]);
  });

});
