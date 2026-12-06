import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent.ts";
import { toDisplay } from "../src/display/build.ts";
import { GIRAFFE } from "../src/endpoints.ts";
import { LOOK_UP, lookUp } from "../src/finish/lookUp.ts";
import { TOOL_PARALLELISM } from "../src/limits.ts";
import { tablePrices } from "../src/prices.ts";
import { openSession } from "../src/session.ts";
import type { RunOutput } from "../src/trace.ts";
import { fakeAnyApi, postRow, ScriptedModel, searchRow, services, toolCall } from "./fakes.ts";

const QUESTION = "Find pottery creators";
const search = toolCall("s", "search_videos", { query: "ceramic mugs" });
const inspect = toolCall("i", "inspect_creator", { handle: "amber" });
/** A finish listing amber; `region` adds the agent's own country limit, as an assumption. */
const lister = (id: string, answer = "Potters who glaze mugs.", region?: string) => () => [
  toolCall(id, "finish", { answer, creators: [{ handle: "amber", proof_video_id: "721", criteria: [] }], ...(region ? { checks: [{ kind: "proof_region", value: region, from: "assumption" }] } : {}) }),
];
const FLAGGED = "Potters. One has 721 followers.";

/** TikTok with a home country per handle (null: none given) and, per call to `tiktok.profile`, a follower count (null: not found). */
function tiktok(countries: Record<string, string | null>, followers: (call: number) => number | null = () => 900, prices = tablePrices()) {
  let profileCalls = 0;
  return fakeAnyApi(
    {
      "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340, "Glazing a mug.")], nextCursor: null }),
      "tiktok.profile": (body) => {
        const n = followers((profileCalls += 1));
        return n === null ? null : { handle: body.handle, followers: n, bio: "potter" };
      },
      "tiktok.profile_videos": (body) => ({ videos: [postRow("731", String(body.handle), 300, 2)] }),
      "tiktok.profile_region": (body) => {
        const region = countries[String(body.handle)];
        return region ? { handle: body.handle, profileUrl: `https://www.tiktok.com/@${String(body.handle)}`, region } : null;
      },
    },
    undefined,
    prices,
  );
}

type Api = ReturnType<typeof tiktok>;
const requests = (api: Api, endpoint: string) => api.requests.filter((r) => r.endpoint === endpoint);
const lookups = (out: RunOutput) => out.trace.flatMap((t) => t.toolCalls).filter((c) => c.name === LOOK_UP);
const run = (api: Api, script: ConstructorParameters<typeof ScriptedModel>[0], question = QUESTION) => runAgent(question, { kind: "free" }, services(api.make, new ScriptedModel(script)));

describe("every creator an answer with a country limit names gets one home country lookup (2026-12-05 country brief, item 1)", () => {
  it("looks up a creator the model already inspected, pinned to its source, and keeps both the profile and the country", async () => {
    const api = tiktok({ amber: "CA" });
    const out = await run(api, [() => [search, inspect], lister("f", undefined, "CA")]);
    expect(requests(api, "tiktok.profile")).toHaveLength(1);
    expect(requests(api, "tiktok.profile_region").map((r) => r.body)).toEqual([{ handle: "amber", source: [GIRAFFE], allowFallbacks: false }]);
    expect(lookups(out).map((c) => c.result)).toEqual([{ countries: { amber: "found" }, countries_found: 1 }]);
    expect(out.answer.creators[0]).toMatchObject({ handle: "amber", followers: 900, homeCountry: "CA" });
    const shown = toDisplay(out).steps.find((s) => s.label === "Read where the creators in the answer are based");
    expect(shown).toMatchObject({ failed: false, detail: "1 country found" });
    expect(shown?.costUsd).toBeGreaterThan(0);
  });

  it("never repeats a lookup for a retry, whatever the first one found", async () => {
    const api = tiktok({ amber: null });
    const out = await run(api, [() => [search], lister("f1", FLAGGED, "US"), lister("f2", undefined, "US")]);
    expect(requests(api, "tiktok.profile_region")).toHaveLength(1);
    expect(lookups(out).map((c) => c.result.countries)).toEqual([{ amber: "not_found" }]);
    expect(out.answer.creators[0]?.homeCountry).toBeNull();
  });

  it("keeps a country that arrived before the profile, and never takes it for the profile", async () => {
    const api = tiktok({ amber: "GB" }, (call) => (call === 1 ? null : 900));
    const out = await run(api, [() => [search], lister("f1", FLAGGED, "GB"), () => [inspect], lister("f2", undefined, "GB")]);
    expect(requests(api, "tiktok.profile")).toHaveLength(2);
    expect(requests(api, "tiktok.profile_region")).toHaveLength(1);
    expect(out.answer.creators[0]).toMatchObject({ handle: "amber", followers: 900, homeCountry: "GB" });
  });

  it("with money for less than everything, reads every profile that fits before any country takes money", async () => {
    const handles = Array.from({ length: TOOL_PARALLELISM + 2 }, (_, i) => `maker${i}`);
    const api = fakeAnyApi({
      "tiktok.profile": (body) => ({ handle: body.handle, followers: 100, bio: "" }),
      "tiktok.profile_region": (body) => ({ handle: body.handle, profileUrl: "", region: "US" }),
    });
    const probe = openSession("q", { kind: "free" }, services(api.make, new ScriptedModel([])));
    const held = probe.ctx.budget.limitUsd - probe.ctx.budget.spendableUsd;
    const profileUsd = tablePrices()["tiktok.profile"] ?? 0;
    const session = openSession("q", { kind: "wallet", budgetUsd: held + handles.length * profileUsd + profileUsd / 2 }, services(api.make, new ScriptedModel([])));
    const creators = handles.map((handle) => ({ handle, platform: "tiktok" as const }));
    const done = await lookUp(session.ctx, { profiles: creators, countries: creators }, 0);
    expect(Object.values(done.result.profiles as Record<string, string>)).toEqual(handles.map(() => "fetched"));
    expect(Object.values(done.result.countries as Record<string, string>)).toEqual(handles.map(() => "refused"));
  });

  it("looks up the forced finish's candidates before its limits leave them out", async () => {
    const api = tiktok({ amber: "CA" });
    const out = await run(api, [() => [search, inspect], () => [search]], "Find US pottery creators");
    expect(out.answer.finishedBy).toBe("forced");
    expect(lookups(out).map((c) => c.result.countries)).toEqual([{ amber: "found" }]);
    expect(out.answer.creators).toEqual([]);
    expect(out.answer.excluded.count).toBe(1);
  });

  it("with the endpoint unavailable, looks up no country and runs as before", async () => {
    const prices = { ...tablePrices(), "tiktok.profile_region": null };
    const seen = tiktok({ amber: "CA" }, () => 900, prices);
    const out = await run(seen, [() => [search], lister("f", undefined, "US")]);
    expect(requests(seen, "tiktok.profile_region")).toEqual([]);
    expect(lookups(out).map((c) => c.result)).toEqual([{ profiles: { amber: "fetched" }, read: 1 }]);
    expect(toDisplay(out).steps.some((s) => s.label === "Read the follower counts of the creators in the answer")).toBe(true);
    expect(out.answer.creators[0]?.homeCountry).toBeNull();
    const inspected = tiktok({ amber: "CA" }, () => 900, prices);
    expect(lookups(await run(inspected, [() => [search, inspect], lister("f", undefined, "US")]))).toEqual([]);
  });
});

describe("no home country is looked up without a country limit (2026-12-06)", () => {
  it("on a model finish, reads the listed creator's profile and never its country", async () => {
    const api = tiktok({ amber: "CA" });
    const out = await run(api, [() => [search], lister("f")]);
    expect(requests(api, "tiktok.profile")).toHaveLength(1);
    expect(requests(api, "tiktok.profile_region")).toEqual([]);
    expect(lookups(out).map((c) => c.result)).toEqual([{ profiles: { amber: "fetched" }, read: 1 }]);
    expect(out.answer.creators[0]).toMatchObject({ handle: "amber", followers: 900, homeCountry: null });
  });

  it("on a forced finish, lists the inspected creator without asking its country", async () => {
    const api = tiktok({ amber: "CA" });
    const out = await run(api, [() => [search, inspect], () => [search]]);
    expect(out.answer.finishedBy).toBe("forced");
    expect(requests(api, "tiktok.profile_region")).toEqual([]);
    expect(lookups(out)).toEqual([]);
    expect(out.answer.creators[0]).toMatchObject({ handle: "amber", followers: 900, homeCountry: null });
  });

  it("looks up a fallback finish's country limit for a creator whose video arrived before a retry without one", async () => {
    let searches = 0;
    const api = fakeAnyApi({
      "tiktok.search_keyword": () => {
        searches += 1;
        return {
          videos: [searches === 1 ? searchRow("720", "bea", 340, "Glazing a mug.") : searchRow("721", "amber", 340, "Throwing clay.")],
          nextCursor: null,
        };
      },
      "tiktok.profile": (body) => ({ handle: body.handle, followers: 900, bio: "potter" }),
      "tiktok.profile_region": (body) => ({ handle: body.handle, profileUrl: "", region: body.handle === "bea" ? "US" : "CA" }),
    });
    const f1 = () => [
      toolCall("f1", "finish", {
        answer: "Potters in the US.",
        checks: [{ kind: "proof_region", value: "US", from: "assumption" }],
        creators: [
          { handle: "bea", proof_video_id: "720", criteria: [] },
          { handle: "amber", proof_video_id: "721", criteria: [] },
        ],
      }),
    ];
    const f2 = () => [toolCall("f2", "finish", { answer: "Potters.", creators: [{ handle: "amber", proof_video_id: "721", criteria: [] }] })];
    const search2 = toolCall("s2", "search_videos", { query: "throwing clay" });
    const out = await run(api, [() => [search], f1, () => [search2], f2]);
    expect(requests(api, "tiktok.profile_region").map((r) => r.body.handle)).toEqual(["bea", "amber"]);
    const amber = out.answer.creators.find((c) => c.handle === "amber");
    expect(amber?.homeCountry).toBe("CA");
    expect(amber?.criteria.find((c) => c.check?.kind === "proof_region")?.state).toBe("contradicted");
  });
});
