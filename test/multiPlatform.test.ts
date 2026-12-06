import { afterEach, describe, expect, it, vi } from "vitest";
import { runAgent } from "../src/agent.ts";
import { handlesToLookUp, lookUp } from "../src/finish/lookUp.ts";
import { detectQuestionPlatforms } from "../src/intake/platforms.ts";
import type { ChatModel, ChatRequest, Completion } from "../src/llm.ts";
import type { Platform } from "../src/platform.ts";
import { openSession } from "../src/session.ts";
import { runResearchTool } from "../src/tools/dispatch.ts";
import { researchTools } from "../src/tools/schemas.ts";
import { DAY, fakeAnyApi, NOW_SEC, postRow, proposeLimitsOn, ScriptedModel, searchRow, services, toolCall, verifierSaying } from "./fakes.ts";
import { IG_VIDEO } from "./instagramMedia.ts";

// ffmpeg cannot downscale the fake bytes these tests fetch, so the downscale step hands back a stand-in copy.
vi.mock("../src/video/downscale.ts", () => ({ downscaleVideo: async () => new Uint8Array(5) }));

const REEL = "DXHRGxvzdVo";
const reel = (shortcode: string, username: string, over: Record<string, unknown> = {}) => ({ shortcode, username, caption: "pottery reel", views: 5000, likes: 10, createdUtc: NOW_SEC - 2 * DAY, durationSeconds: 10, videoUrl: IG_VIDEO, ...over });
type Api = ReturnType<typeof fakeAnyApi>;
const endpoints = (api: Api) => api.requests.map((r) => r.endpoint);

function session(api: Api, platforms: Platform[]) {
  const s = openSession("q", { kind: "free" }, services(api.make, new ScriptedModel([])));
  s.ctx.allowedPlatforms = new Set(platforms);
  return s;
}
const run = (s: ReturnType<typeof session>, name: string, args: Record<string, unknown>) => runResearchTool(s.ctx, name, JSON.stringify(args));

describe("the platforms a question names (Kevin, 2026-12-06)", () => {
  it.each([
    ["Find TikTok creators who review whisks", ["tiktok"]],
    ["TikTokers who glaze mugs", ["tiktok"]],
    ["Find Reels creators who cook", ["instagram"]],
    ["Instagram pottery creators", ["instagram"]],
    ["IG creators under 10k followers", ["instagram"]],
    ["TikTok reels about pottery", ["tiktok"]],
    ["Creators on TikTok and Instagram who bake", ["tiktok", "instagram"]],
    ["TikTok and Reels creators who bake", ["tiktok", "instagram"]],
    ["Short-form video creators who bake", null],
    ["Find pottery creators on Instagram only, not TikTok.", ["instagram"]],
    ["Find pottery creators on TikTok, not Instagram.", ["tiktok"]],
    ["Find pottery creators on TikTok, not Instagram Reels.", ["tiktok"]],
    ["Find pottery creators, not TikTok.", ["instagram"]],
    ["Find pottery creators, not Instagram Reels.", ["tiktok"]],
    ["Pottery creators without TikTok reels, on Instagram", ["instagram"]],
  ])("%j names %j", (question, platforms) => expect(detectQuestionPlatforms(question)).toEqual(platforms));

  const intakeRun = async (question: string, intake: (req: ChatRequest) => string) => {
    const api = fakeAnyApi({});
    const out = await runAgent(question, { kind: "free" }, services(api.make, new ScriptedModel([() => [toolCall("f", "finish", { answer: "None." })]], 0.0002, undefined, undefined, intake)));
    return out.intake.platforms;
  };

  it("keeps a single-platform question to its network even when the intake step fails, and researches both when the question names neither", async () => {
    expect(await intakeRun("Find Reels creators who cook", () => "not json")).toEqual(["instagram"]);
    expect(await intakeRun("Find Instagram pottery creators", () => "not json")).toEqual(["instagram"]);
    expect(await intakeRun("Find TikTok creators who cook", () => "not json")).toEqual(["tiktok"]);
    expect(await intakeRun("Find short-form video creators who cook", () => "not json")).toEqual(["tiktok", "instagram"]);
    expect(await intakeRun("Find short-form video creators who cook", proposeLimitsOn(["tiktok", "instagram"]))).toEqual(["tiktok", "instagram"]);
    expect(await intakeRun("Find TikTok creators who cook", proposeLimitsOn(["tiktok", "instagram"]))).toEqual(["tiktok"]);
  });

  it("keeps a network the question rules out out of the run, whether the intake step reads it or fails", async () => {
    for (const [question, only] of [["Find pottery creators on Instagram only, not TikTok.", "instagram"], ["Find pottery creators on TikTok, not Instagram.", "tiktok"]] as const) {
      expect(await intakeRun(question, proposeLimitsOn([only]))).toEqual([only]);
      expect(await intakeRun(question, () => "not json")).toEqual([only]);
    }
    expect(await intakeRun("Find pottery creators on Instagram, anything but TikTok", proposeLimitsOn(["instagram"]))).toEqual(["instagram"]);
  });

  it("offers account search and a platform choice only where they apply", () => {
    const names = (p: Platform[]) => researchTools(new Set(p)).map((t) => t.function.name);
    expect(names(["instagram"])).not.toContain("search_accounts");
    expect(names(["tiktok"])).toContain("search_accounts");
    const props = (p: Platform[]) => (researchTools(new Set(p))[0]?.function.parameters as { properties: Record<string, unknown> }).properties;
    expect(props(["instagram"]).platform).toBeUndefined();
    expect(props(["tiktok", "instagram"]).platform).toEqual({ type: "string", enum: ["tiktok", "instagram"] });
  });
});

describe("no call reads a network the question does not research", () => {
  const both = () =>
    fakeAnyApi({
      "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340)] }),
      "instagram.reels_search": () => ({ reels: [reel(REEL, "naoki")] }),
      "instagram.profile": (body) => ({ handle: body.handle, followers: 100, bio: "clay" }),
    });

  it("on a TikTok question: every tool, the reel lookup and the finish's profile lookup refuse Instagram before any request", async () => {
    const api = both();
    const s = session(api, ["tiktok"]);
    expect(await run(s, "search_videos", { platform: "instagram", query: "pottery" })).toMatchObject({ error: expect.stringMatching(/Instagram is not part of this question/) });
    expect(await run(s, "inspect_creator", { platform: "instagram", handle: "naoki" })).toMatchObject({ error: expect.stringMatching(/not part of this question/) });
    expect(await run(s, "read_transcript", { video: `reel:${REEL}` })).toMatchObject({ error: "instagram is not part of this question" });
    expect(await run(s, "inspect_video", { video: `https://www.instagram.com/reel/${REEL}/` })).toMatchObject({ error: "instagram is not part of this question" });
    s.ctx.store.putVideo({ ...searchRow("0", "x", 0), platform: "instagram", id: `reel:${REEL}`, author: "naoki", url: `https://www.instagram.com/reel/${REEL}/`, foundBy: [], hashtags: [], image: null } as never);
    const want = handlesToLookUp(s.ctx, [{ handle: "naoki", platform: "instagram", proof_video_id: `reel:${REEL}` }], true);
    expect(want).toEqual({ profiles: [{ handle: "naoki", platform: "instagram" }], countries: [] });
    await lookUp(s.ctx, want, 0);
    expect(s.ctx.anyapi.available("instagram.account_about")).toBe(false);
    expect(endpoints(api).filter((e) => e.startsWith("instagram."))).toEqual([]);
  });

  it("on an Instagram question: tools default to Instagram and never fall back to TikTok", async () => {
    const api = both();
    const s = session(api, ["instagram"]);
    expect(await run(s, "search_videos", { query: "pottery" })).toMatchObject({ platform: "instagram", new_videos: 1 });
    expect(await run(s, "search_videos", { platform: "tiktok", query: "pottery" })).toMatchObject({ error: expect.stringMatching(/TikTok is not part of this question/) });
    expect(await run(s, "read_transcript", { video: "721" })).toMatchObject({ error: "tiktok is not part of this question" });
    expect(await run(s, "search_accounts", { query: "pottery" })).toMatchObject({ error: "tiktok is not part of this question" });
    expect(await s.ctx.anyapi.run("tiktok.profile", { handle: "amber" })).toMatchObject({ ok: false });
    expect(endpoints(api).filter((e) => e.startsWith("tiktok."))).toEqual([]);
  });

  it("pages the same query on each network with that network's own cursor", async () => {
    const api = fakeAnyApi({
      "tiktok.search_keyword": (body) => ({ videos: [searchRow(body.cursor ? "722" : "721", "amber", 340)], nextCursor: body.cursor ? null : "tt-2" }),
      "instagram.reels_search": (body) => ({ reels: [reel(body.cursor ? "DXHRGxvzdV2" : REEL, "naoki")], nextCursor: body.cursor ? null : "ig-2" }),
    });
    const s = session(api, ["tiktok", "instagram"]);
    for (const platform of ["tiktok", "instagram", "tiktok", "instagram"]) await run(s, "search_videos", { platform, query: "Pottery" });
    expect(api.requests.map((r) => [r.endpoint, r.body.cursor ?? null])).toEqual([
      ["tiktok.search_keyword", null],
      ["instagram.reels_search", null],
      ["tiktok.search_keyword", "tt-2"],
      ["instagram.reels_search", "ig-2"],
    ]);
  });
});

describe("a free run's Instagram allowance (FREE_IG_BUDGET_USD)", () => {
  // Each call is settled at its reserved price, so the allowance holds ten reel searches and refuses the eleventh.
  const igSearches = () => Array.from({ length: 11 }, (_, i) => toolCall(`ig${i}`, "search_videos", { platform: "instagram", query: `pottery ${i}` }));
  const api = () =>
    fakeAnyApi(
      {
        "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340)] }),
        "tiktok.profile": (body) => ({ handle: body.handle, followers: 900, bio: "potter" }),
        "instagram.reels_search": (body) => ({ reels: [reel(`DX${String(body.query).replace(/\D/g, "").padStart(4, "0")}aaa`, "clayig")] }),
        "instagram.profile": (body) => ({ handle: body.handle, followers: 700, bio: "clay" }),
      },
      0.01,
    );

  it("on a combined run refuses only Instagram, never the question, and TikTok research finishes with no budget note", async () => {
    const a = api();
    const script = [() => [...igSearches(), toolCall("tt", "search_videos", { platform: "tiktok", query: "pottery" })], () => [toolCall("f", "finish", { answer: "A potter.", creators: [{ handle: "amber", proof_video_id: "721", criteria: [] }] })]];
    const out = await runAgent("Find pottery creators", { kind: "free" }, services(a.make, new ScriptedModel(script, 0.0002, verifierSaying("supported"), undefined, proposeLimitsOn(null))));
    const refused = out.trace[0]?.toolCalls.filter((c) => c.result.platform_refused === "instagram") ?? [];
    expect(refused).toHaveLength(1);
    expect(refused[0]?.result).toEqual({ error: expect.stringMatching(/^Instagram's free allowance for this question is used up\. Continue researching on TikTok/), platform_refused: "instagram" });
    expect(out.costs.refusedCalls).toBe(0);
    expect(out.answer).toMatchObject({ finishedBy: "model", budgetNote: null });
    expect(out.answer.creators.map((c) => [c.handle, c.platform])).toEqual([["amber", "tiktok"]]);
    const { toDisplay } = await import("../src/display/build.ts");
    expect(toDisplay(out).steps.filter((s) => s.detail === "Not run: Instagram allowance reached")).toHaveLength(1);
  });

  it("on an Instagram-only run ends the research as the question's limit, says so, and calls no TikTok endpoint", async () => {
    const a = api();
    const script = [() => igSearches(), () => [toolCall("f", "finish", { answer: "A potter.", creators: [{ handle: "clayig", proof_video_id: "reel:DX0000aaa", criteria: [] }] })]];
    const out = await runAgent("Find Instagram Reels pottery creators", { kind: "free" }, services(a.make, new ScriptedModel(script, 0.0002, verifierSaying("supported"))));
    expect(out.trace[0]?.toolCalls.filter((c) => c.result.refused === true && c.result.platform_refused === "instagram")).toHaveLength(1);
    expect(out.answer.finishedBy).toBe("model");
    expect(out.answer.creators.map((c) => [c.handle, c.platform, c.followers])).toEqual([["clayig", "instagram", 700]]);
    expect(out.answer.budgetNote).toBe("Since you're on the free tier ($0.02 of Instagram research per question), I stopped after 10 searches and 1 creators checked; a larger budget would let me look further.");
    expect(endpoints(a).filter((e) => e.startsWith("tiktok."))).toEqual([]);
  });
});

describe("the finish's country look-up on a free Instagram-only run with a country limit", () => {
  const igSearches = () => Array.from({ length: 11 }, (_, i) => toolCall(`ig${i}`, "search_videos", { query: `pottery ${i}` }));
  const runWith = async (country: string | null) => {
    const a = fakeAnyApi({
      "instagram.reels_search": (body) => ({ reels: [reel(`DX${String(body.query).replace(/\D/g, "").padStart(4, "0")}aaa`, "clayig")] }),
      "instagram.profile": (body) => ({ handle: body.handle, followers: 700, bio: "clay" }),
      "instagram.account_about": (body) => ({ username: body.handle, country }),
    }, 0.01);
    const script = [() => igSearches(), () => [toolCall("f", "finish", { answer: "A potter.", creators: [{ handle: "clayig", proof_video_id: "reel:DX0000aaa", criteria: [] }] })]];
    const out = await runAgent("Find 3 US Instagram Reels pottery creators", { kind: "free" }, services(a.make, new ScriptedModel(script, 0.0002, verifierSaying("supported"), undefined, proposeLimitsOn(["instagram"]))));
    return { a, out };
  };

  it("reads the listed creator's country from the question's budget after the research used Instagram's allowance", async () => {
    const { a, out } = await runWith("United States");
    expect(out.trace[0]?.toolCalls.filter((c) => c.result.platform_refused === "instagram")).toHaveLength(1);
    expect(a.requests.filter((r) => r.endpoint === "instagram.account_about").map((r) => r.body.handle)).toEqual(["clayig"]);
    expect(out.answer.creators[0]).toMatchObject({ handle: "clayig", platform: "instagram", homeCountry: "US" });
  });

  it("says a reel gives no posted-from country when the creator shares none", async () => {
    const { out } = await runWith(null);
    expect(out.answer.limitsNote).toContain("The creator listed has no known home country on Instagram, where reels do not say where they were posted, so that creator's country could not be confirmed.");
    expect(out.answer.limitsNote).not.toContain("decided on where the proof video was posted");
  });

  it("writes the plural Instagram country note without a double negative when all listed creators share none", async () => {
    const api = fakeAnyApi({
      "instagram.reels_search": () => ({ reels: [reel("R1111", "igone"), reel("R2222", "igtwo")] }),
      "instagram.profile": (body) => ({ handle: body.handle, followers: 4000, bio: "pottery" }),
      "instagram.account_about": (body) => ({ username: body.handle, country: null }),
    });
    const script = [
      () => [toolCall("s", "search_videos", { query: "pottery" })],
      () => [toolCall("f", "finish", { answer: "Two potters.", creators: [{ handle: "igone", proof_video_id: "reel:R1111", criteria: [] }, { handle: "igtwo", proof_video_id: "reel:R2222", criteria: [] }] })],
    ];
    const out = await runAgent("Find 2 US Instagram Reels pottery creators", { kind: "free" }, services(api.make, new ScriptedModel(script, 0.0002, undefined, undefined, proposeLimitsOn(["instagram"]))));
    expect(out.answer.limitsNote).toContain("None of the 2 creators listed has a known home country on Instagram, where reels do not say where they were posted, so their country could not be confirmed.");
    expect(out.answer.limitsNote).not.toContain("has no known");
  });
});

describe("inspect_video on an Instagram reel", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });
  const watcher: ChatModel = { complete: async () => ({ content: JSON.stringify({ observations: [{ at: "0:01", what: "a wheel" }], on_screen_text: [], looked_at: "the reel", hypothesis: "a guess" }), toolCalls: [], costUsd: 0.000001, finishReason: "stop" }) as Completion };
  const FRESH = IG_VIDEO.replace("scontent-ams4-1", "scontent-lga3-1");

  async function watch(first: number) {
    const api = fakeAnyApi({ "instagram.reels_search": () => ({ reels: [reel(REEL, "naoki")] }), "instagram.post": () => ({ shortcode: REEL, owner: "naoki", videoUrl: FRESH, durationSeconds: 10 }) });
    const files: string[] = [];
    globalThis.fetch = async (url) => {
      files.push(String(url) === IG_VIDEO ? "cached" : "fresh");
      return new Response(new Uint8Array(100), { status: String(url) === IG_VIDEO ? first : 200 });
    };
    const s = openSession("q", { kind: "free" }, { ...services(api.make, watcher) });
    s.ctx.allowedPlatforms = new Set(["instagram"]);
    await run(s, "search_videos", { query: "pottery" });
    const result = await run(s, "inspect_video", { video: `reel:${REEL}` });
    return { result, files, posts: endpoints(api).filter((e) => e === "instagram.post").length };
  }

  it("watches from the link the search gave, with no other call", async () => {
    expect(await watch(200)).toMatchObject({ result: { evidence_id: `w:reel:${REEL}`, creator: "@naoki" }, files: ["cached"], posts: 0 });
  });

  it.each([403, 410])("asks instagram.post for a fresh link when the one it has answers %i", async (status) => {
    expect(await watch(status)).toMatchObject({ result: { evidence_id: `w:reel:${REEL}` }, files: ["cached", "fresh"], posts: 1 });
  });
});

describe("home countries on a combined run with a country limit", () => {
  const api = () =>
    fakeAnyApi({
      "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340)] }),
      "tiktok.profile": (body) => ({ handle: body.handle, followers: 900, bio: "potter" }),
      "tiktok.profile_videos": (body) => ({ videos: [postRow("731", String(body.handle), 300, 2)] }),
      "tiktok.profile_region": (body) => ({ handle: body.handle, region: "US" }),
      "instagram.reels_search": () => ({ reels: [reel(REEL, "naoki")] }),
      "instagram.profile": (body) => ({ handle: body.handle, followers: 4000, bio: "clay" }),
      "instagram.account_about": (body) => ({ username: body.handle, country: "United States" }),
    });
  const script = [
    () => [toolCall("t", "search_videos", { platform: "tiktok", query: "pottery" }), toolCall("i", "search_videos", { platform: "instagram", query: "pottery" })],
    () => [toolCall("f", "finish", { answer: "Potters.", creators: [{ handle: "amber", proof_video_id: "721", criteria: [] }, { handle: "naoki", proof_video_id: `reel:${REEL}`, criteria: [] }] })],
  ];

  it("reads Instagram's country name as a code, decides the limit on it, and reads no country without a limit", async () => {
    const a = api();
    const out = await runAgent("Find US pottery creators", { kind: "free" }, services(a.make, new ScriptedModel(script, 0.0002, verifierSaying("supported"), undefined, proposeLimitsOn(null))));
    const naoki = out.answer.creators.find((c) => c.platform === "instagram");
    expect(naoki).toMatchObject({ handle: "naoki", homeCountry: "US", followers: 4000 });
    expect(naoki?.criteria.find((k) => k.check?.kind === "proof_region")).toMatchObject({ criterion: "based in the United States", state: "supported", evidenceId: "ig:@naoki" });
    expect(a.requests.filter((r) => r.endpoint === "instagram.account_about").map((r) => r.body.handle)).toEqual(["naoki"]);
    const b = api();
    await runAgent("Find pottery creators", { kind: "free" }, services(b.make, new ScriptedModel(script, 0.0002, verifierSaying("supported"), undefined, proposeLimitsOn(null))));
    expect(endpoints(b).filter((e) => e === "instagram.account_about" || e === "tiktok.profile_region")).toEqual([]);
  });
});
