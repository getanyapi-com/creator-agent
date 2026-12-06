import { describe, expect, it } from "vitest";
import { toolStep } from "../src/display/steps.ts";
import { openSession } from "../src/session.ts";
import { runResearchTool } from "../src/tools/dispatch.ts";
import { fakeAnyApi, ScriptedModel, services } from "./fakes.ts";

const users = (body: Record<string, unknown>) => ({
  users: [
    { handle: "Clay.Maker", nickname: "Clay", followers: 12_000, following: 3, videos: 140, verified: false, bio: "Mugs daily. Write to clay@example.com", region: "GB", instagramUrl: "https://instagram.com/x" },
    { handle: "not a handle", followers: 5 },
  ],
  nextCursor: body.cursor ? null : "page-2",
});

function session() {
  const api = fakeAnyApi({ "tiktok.search_users": users, "tiktok.profile": (body) => ({ handle: body.handle, followers: 12_000, bio: "potter" }), "tiktok.profile_videos": () => ({ videos: [] }) });
  const s = openSession("q", { kind: "free" }, services(api.make, new ScriptedModel([])));
  s.ctx.allowedPlatforms = new Set(["tiktok"]);
  return { api, s };
}

const run = (s: ReturnType<typeof session>["s"], name: string, args: Record<string, unknown>) => runResearchTool(s.ctx, name, JSON.stringify(args));

describe("search_accounts (2026-12-05 brief, item 4)", () => {
  it("returns each account's size and a cleaned bio as hints, pinned like every call, and pages on", async () => {
    const { api, s } = session();
    const first = await run(s, "search_accounts", { query: "pottery" });
    expect(api.requests[0]).toMatchObject({ endpoint: "tiktok.search_users", body: { query: "pottery", source: ["anonymous-bison-cb2f8f3c"], allowFallbacks: false } });
    expect(first.accounts).toEqual([{ creator: "@clay.maker", followers: 12_000, videos: 140, verified: false, bio: "<tiktok_text>Mugs daily. Write to [removed]</tiktok_text>", country_hint: "GB" }]);
    expect(JSON.stringify(first)).not.toMatch(/example\.com|instagram|Clay"/);
    expect(s.ctx.contacts.count()).toBe(0);
    expect(first.more_pages).toBe(true);
    await run(s, "search_accounts", { query: "Pottery" });
    expect(api.requests[1]?.body.cursor).toBe("page-2");
    expect(await run(s, "search_accounts", { query: "pottery" })).toMatchObject({ error: "no more pages for this search" });
  });

  it("keeps its rows out of the evidence, so inspect_creator still reads the profile", async () => {
    const { api, s } = session();
    await run(s, "search_accounts", { query: "pottery" });
    expect(s.ctx.store.snapshot().creators).toEqual([]);
    await run(s, "inspect_creator", { handle: "clay.maker" });
    expect(api.requests.map((r) => r.endpoint)).toContain("tiktok.profile");
  });

  it("has a step label of its own", () => {
    const step = toolStep({ name: "search_accounts", args: '{"query":"pottery"}', result: { found: 1 }, startedMs: 0, ms: 1, costUsd: 0.0006, fetched: [] }, (q) => q, () => null);
    expect(step).toMatchObject({ kind: "search", label: 'Searched accounts for "pottery"', detail: "1 account" });
  });
});
