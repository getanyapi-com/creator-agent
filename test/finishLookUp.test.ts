import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent.ts";
import { toDisplay } from "../src/display/build.ts";
import { LOOK_UP } from "../src/finish/lookUp.ts";
import { fakeAnyApi, ScriptedModel, searchRow, services, toolCall } from "./fakes.ts";

const QUESTION = "Find pottery creators under 10,000 followers";
const search = () => [toolCall("s", "search_videos", { query: "ceramic mugs" })];
const lister = (id: string, ...handles: [string, string][]) => () => [
  toolCall(id, "finish", {
    answer: "Potters who glaze mugs.",
    creators: handles.map(([handle, video]) => ({ handle, proof_video_id: video, criteria: [] })),
  }),
];

function tiktok(followers: Record<string, number | null>) {
  return fakeAnyApi({
    "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340, "Glazing a mug."), searchRow("722", "bea", 410, "Throwing a bowl.")], nextCursor: null }),
    "tiktok.profile": (body) => {
      const n = followers[String(body.handle)];
      return n === null || n === undefined ? null : { handle: body.handle, followers: n, bio: "potter" };
    },
  });
}

const profileRequests = (api: ReturnType<typeof tiktok>, handle: string) => api.requests.filter((r) => r.endpoint === "tiktok.profile" && r.body.handle === handle).length;

describe("every listed creator's profile is read before the limits are checked (2026-12-05 brief, item 3)", () => {
  it("reads the profile of a listed creator seen only in a search, and decides the follower limit on its count", async () => {
    const api = tiktok({ amber: 900 });
    const llm = new ScriptedModel([search, lister("f", ["amber", "721"])]);
    const out = await runAgent(QUESTION, { kind: "free" }, services(api.make, llm));
    expect(profileRequests(api, "amber")).toBe(1);
    const check = out.answer.creators[0]?.criteria.find((k) => k.check?.kind === "followers_at_most");
    expect(check?.state).toBe("supported");
    const step = out.trace.flatMap((t) => t.toolCalls).find((c) => c.name === LOOK_UP);
    expect(step?.costUsd).toBeGreaterThan(0);
    expect(step?.result).toMatchObject({ profiles: { amber: "fetched" }, read: 1 });
    const shown = toDisplay(out).steps.find((s) => s.label === "Read the follower counts and home countries of the creators in the answer");
    expect(shown).toMatchObject({ failed: false, detail: "1 profile read, 0 countries found" });
    expect(shown?.costUsd).toBeGreaterThan(0);
  });

  it("sends back a finish listing a creator the lookup shows outside the question's follower limit", async () => {
    const api = tiktok({ amber: 50_000, bea: 900 });
    const llm = new ScriptedModel([search, lister("f1", ["amber", "721"]), lister("f2", ["amber", "721"], ["bea", "722"])]);
    const out = await runAgent(QUESTION, { kind: "free" }, services(api.make, llm));
    const sentBack = JSON.parse(String(llm.requests[2]?.messages.find((m) => m.role === "tool" && m.tool_call_id === "f1")?.content)) as { accepted: boolean; failed_claims: { claim: string }[] };
    expect(sentBack.accepted).toBe(false);
    expect(sentBack.failed_claims.map((f) => f.claim)).toContain("@amber");
    expect(out.answer.creators.map((c) => c.handle)).toEqual(["bea"]);
    expect(profileRequests(api, "amber")).toBe(1);
  });

  it("never asks again for a profile an earlier finish could not find", async () => {
    const api = tiktok({ amber: null });
    const flagged = () => [toolCall("f1", "finish", { answer: "Potters. One has 721 followers.", creators: [{ handle: "amber", proof_video_id: "721", criteria: [] }] })];
    const llm = new ScriptedModel([search, flagged, lister("f2", ["amber", "721"])]);
    const out = await runAgent(QUESTION, { kind: "free" }, services(api.make, llm));
    expect(llm.requests).toHaveLength(3);
    expect(profileRequests(api, "amber")).toBe(1);
    const lookups = out.trace.flatMap((t) => t.toolCalls).filter((c) => c.name === LOOK_UP);
    expect(lookups.map((c) => c.result.profiles)).toEqual([{ amber: "not_found" }]);
    expect(out.answer.creators[0]?.criteria.find((k) => k.check)?.state).toBe("unknown");
  });
});
