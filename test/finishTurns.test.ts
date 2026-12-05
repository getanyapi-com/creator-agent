import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent.ts";
import { FINISH_ONLY_FROM, MAX_TURNS } from "../src/prompt.ts";
import { fakeAnyApi, ScriptedModel, searchRow, services, toolCall } from "./fakes.ts";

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
