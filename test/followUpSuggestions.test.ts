import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent.ts";
import { toDisplay } from "../src/display/build.ts";
import type { ChatRequest } from "../src/llm.ts";
import { fakeAnyApi, postRow, ScriptedModel, searchRow, services, toolCall, verifierSaying } from "./fakes.ts";

const api = () =>
  fakeAnyApi({
    "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340, "Glazing a mug, my pottery studio")], nextCursor: null }),
    "tiktok.profile": (body) => ({ handle: body.handle, followers: 812, bio: "potter" }),
    "tiktok.profile_videos": (body) => ({ videos: [postRow("722", String(body.handle), 300, 2)] }),
    "tiktok.video_transcript": () => ({ transcript: "today we glaze a mug for the shop" }),
  });

const finish = (followUps: string[]) =>
  toolCall("f1", "finish", {
    answer: "@amber glazes mugs.",
    creators: [{ handle: "amber", proof_video_id: "721", criteria: [{ criterion: "makes pottery", state: "supported", evidence_id: "t:721" }] }],
    follow_ups: followUps,
  });

/** The gate's reply naming each span it finds in the strings it was sent. */
const gateFinding =
  (spans: string[]) =>
  (req: ChatRequest): string => {
    const strings = (JSON.parse(String(req.messages[1]?.content)) as { strings: { index: number; text: string }[] }).strings;
    return JSON.stringify({ found: spans.flatMap((span) => strings.filter((s) => s.text.includes(span)).map((s) => ({ index: s.index, span }))) });
  };

async function run(followUps: string[], gate?: (req: ChatRequest) => string) {
  const search = toolCall("s1", "search_videos", { query: "pottery mugs" });
  const inspect = toolCall("i1", "inspect_creator", { handle: "amber" });
  const transcript = toolCall("t1", "read_transcript", { video: "721" });
  const model = new ScriptedModel([() => [search, inspect], () => [transcript], () => [finish(followUps)]], 0.0002, verifierSaying("supported"), gate);
  const out = await runAgent("Find pottery creators", { kind: "free" }, services(api().make, model), undefined);
  return { out, model, display: toDisplay(out) };
}

describe("follow-up suggestions the agent writes in finish", () => {
  it("reach the display object with their numbers and the run's own handles, past validation and the gate", async () => {
    const { out, model, display } = await run(["Expand to 50k followers", "Find 5 more like @amber", "Read the comments on the glazing video"]);
    expect(out.answer.finishedBy).toBe("model");
    expect(out.answer.followUps).toEqual(["Expand to 50k followers", "Find 5 more like @amber", "Read the comments on the glazing video"]);
    expect(display.followUps).toEqual(["Expand to 50k followers", "Find 5 more like @amber", "Read the comments on the glazing video"]);
    // The gate read them like any other model text.
    expect(String(model.gateRequests[0]?.messages[1]?.content)).toContain("Find 5 more like @amber");
  });

  it("drop one with a contact detail and one naming an unseen creator, without sending the finish back", async () => {
    const { out, model, display } = await run(["Email amber@example.com about rates", "Find more like @ghost_handle", "Check Instagram for potters"]);
    expect(model.requests).toHaveLength(3);
    expect(out.answer.droppedClaims).toEqual([]);
    expect(out.answer.followUps).toEqual(["Check Instagram for potters"]);
    expect(display.followUps).toEqual(["Check Instagram for potters"]);
  });

  it("drop one the gate finds a disguised contact in, and are left out of the display object when none survives", async () => {
    const { out, display } = await run(["Message amber on signal handle amberpots"], gateFinding(["signal handle amberpots"]));
    expect(out.answer.followUps).toEqual(["Message amber on signal handle amberpots"]);
    expect(display.followUps).toBeUndefined();
    expect(JSON.stringify(display)).not.toContain("amberpots");
  });

  it("are left out of the display object when the gate fails, so a disguised contact it would have found never shows", async () => {
    const { out, display } = await run(["Message amber on signal handle amberpots", "Expand to 50k followers"], () => "not json");
    expect(out.gate.path).toBe("patterns");
    expect(display.followUps).toBeUndefined();
    expect(JSON.stringify(display)).not.toContain("amberpots");
  });

  it("drop one holding a link and one naming an unseen one-letter handle, and keep one naming a creator the run read", async () => {
    const { out, display } = await run(["Find more like https://www.tiktok.com/@ghost", "Find more like @x", "Find more like @amber"]);
    expect(out.answer.followUps).toEqual(["Find more like @amber"]);
    expect(display.followUps).toEqual(["Find more like @amber"]);
  });
});
