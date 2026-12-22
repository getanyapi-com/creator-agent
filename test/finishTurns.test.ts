import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent.ts";
import type { ToolCall } from "../src/llm.ts";
import { FINISH_ONLY_FROM, MAX_TURNS } from "../src/prompt.ts";
import { fakeAnyApi, ScriptedModel, searchRow, services, toolCall, verifierSaying } from "./fakes.ts";

const api = () => fakeAnyApi({ "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340, "A ceramic mug being glazed.")], nextCursor: null }) });
const search = () => [toolCall("s", "search_videos", { query: "ceramic mugs" })];
const finish = (answer: string) => () => [toolCall("f", "finish", { answer })];
const FIXED = "A mug glazer.";
const FLAGGED = `${FIXED} The account has 721 followers.`;
const research = (n: number) => Array.from({ length: n }, () => search);

describe("the turn limit and the finish-only turns (2026-12-05 brief, items 1 and 2)", () => {
  it("runs sixteen turns, the last two finish only", () => {
    expect(MAX_TURNS).toBe(16);
    expect(FINISH_ONLY_FROM).toBe(15);
  });

  it("offers only finish, required, at low effort on both finish-only turns and research tools before", async () => {
    const llm = new ScriptedModel([search]);
    await runAgent("Find pottery creators", { kind: "free" }, services(api().make, llm));
    expect(llm.requests).toHaveLength(MAX_TURNS);
    const [research14, only15, only16] = llm.requests.slice(-3);
    expect(research14?.tools?.map((t) => t.function.name)).toContain("search_videos");
    expect(research14?.toolChoice).toBeUndefined();
    for (const r of [only15, only16]) {
      expect(r?.tools?.map((t) => t.function.name)).toEqual(["finish"]);
      expect(r).toMatchObject({ toolChoice: "required", reasoningEffort: "low" });
      expect(r?.messages.at(-1)?.content).toContain("Call finish now");
    }
  });

  it("sends back a finish rejected on turn 15 and accepts its correction on turn 16", async () => {
    const llm = new ScriptedModel([...research(14), finish(FLAGGED), finish(FIXED)]);
    const out = await runAgent("Find pottery creators", { kind: "free" }, services(api().make, llm));
    expect(llm.requests).toHaveLength(16);
    expect(String(llm.requests[15]?.messages.at(-2)?.content)).toContain("failed_claims");
    expect(out.answer).toMatchObject({ finishedBy: "model", directAnswer: FIXED });
  });

  it("does not send back a finish on turn 16: its flagged text is cut", async () => {
    const llm = new ScriptedModel([...research(15), finish(FLAGGED)]);
    const out = await runAgent("Find pottery creators", { kind: "free" }, services(api().make, llm));
    expect(llm.requests).toHaveLength(16);
    expect(out.answer.finishedBy).toBe("model");
    expect(out.answer.directAnswer).toBe(FIXED);
    expect(out.answer.droppedClaims.length).toBeGreaterThan(0);
  });

  it("makes turn 16 the first attempt when turn 15 answers in plain text, with no retry behind it", async () => {
    const llm = new ScriptedModel([...research(14), () => ({ content: "Here are some potters.", finishReason: "stop" }), finish(FLAGGED)]);
    const out = await runAgent("Find pottery creators", { kind: "free" }, services(api().make, llm));
    expect(llm.requests).toHaveLength(16);
    expect(out.answer.directAnswer).toBe(FIXED);
  });
});

describe("a retry never leaves the answer with fewer creators than the sent-back finish earned (q04, 2026-12-05)", () => {
  const potters = () =>
    fakeAnyApi({
      "tiktok.search_keyword": () => ({ videos: [searchRow("11", "amber", 340, "Glazing a mug."), searchRow("12", "basil", 410, "Throwing a bowl."), searchRow("13", "cedar", 520, "Trimming a vase.")], nextCursor: null }),
      "tiktok.profile": (body) => ({ handle: body.handle, followers: 900, bio: "potter" }),
    });
  const listed = (answer: string, creators: [string, string][]) => () => [
    toolCall("f", "finish", { answer, creators: creators.map(([handle, proof]) => ({ handle, proof_video_id: proof, criteria: [] })) }),
  ];
  const three: [string, string][] = [["amber", "11"], ["basil", "12"], ["cedar", "13"]];
  const run = (first: () => ToolCall[], retry: () => ToolCall[]) =>
    runAgent("Find pottery creators", { kind: "free" }, services(potters().make, new ScriptedModel([search, first, retry], 0.0002, verifierSaying("supported"))));

  it("builds the answer from the sent-back finish's passing claims when the retry lists fewer creators", async () => {
    const out = await run(listed("All 721 potters fit.", three), listed("Potters fit.", [["dorian", "[removed]"]]));
    expect(out.answer.finishedBy).toBe("model");
    expect(out.answer.creators.map((c) => c.handle)).toEqual(["amber", "basil", "cedar"]);
    expect(out.answer.droppedClaims.map((d) => d.reason).join(" ")).toContain("figures 721");
    expect(out.answer.droppedClaims.some((d) => d.claim === "@dorian")).toBe(false);
  });

  it("keeps a retry that lists as many creators", async () => {
    const out = await run(listed("All 721 potters fit.", three), listed("These potters fit.", three));
    expect(out.answer.creators.map((c) => c.handle)).toEqual(["amber", "basil", "cedar"]);
    expect(out.answer.directAnswer).toBe("These potters fit.");
    expect(out.answer.droppedClaims).toEqual([]);
  });

  it("keeps the retry of an answer that is patterns and no creators", async () => {
    const patterns = (pattern: string) => () => [toolCall("f", "finish", { answer: "Making videos lead.", patterns: [{ pattern, video_ids: ["11", "12"] }] })];
    const out = await run(patterns("The 721 making videos lead."), patterns("Making videos lead the topic."));
    expect(out.answer.creators).toEqual([]);
    expect(out.answer.patterns.map((p) => p.pattern)).toEqual(["Making videos lead the topic."]);
  });
});
