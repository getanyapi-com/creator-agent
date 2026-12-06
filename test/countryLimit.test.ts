import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent.ts";
import { toDisplay } from "../src/display/build.ts";
import { TOPIC_CRITERION } from "../src/finish/close.ts";
import type { ChatRequest } from "../src/llm.ts";
import type { RunOutput } from "../src/trace.ts";
import { fakeAnyApi, postRow, ScriptedModel, searchRow, services, toolCall, verifierSaying } from "./fakes.ts";

const US = "Find US pottery creators";
const TWO_US = "Find 2 US pottery creators";
const RULE = "based in the United States, or where that is unknown, proof video posted from there";

/** The intake reply for TWO_US: the country limit and the number asked for, each with its exact words. */
const twoUs = () => JSON.stringify({ checks: [{ kind: "proof_region", value: "US", quote: "US" }], wanted: { value: 2, quote: "2 US pottery creators" }, platforms: ["tiktok"] });

type Row = Record<string, unknown>;

/** TikTok whose first search finds `rows`, a later one `later`, with a home country per handle (absent: none given). */
function tiktok(countries: Record<string, string>, rows: Row[], later: Row[] = rows) {
  let searches = 0;
  return fakeAnyApi({
    "tiktok.search_keyword": () => ({ videos: (searches += 1) === 1 ? rows : later, nextCursor: null }),
    "tiktok.profile": (body) => ({ handle: body.handle, followers: 900, bio: "potter" }),
    "tiktok.profile_videos": (body) => ({ videos: [{ ...postRow("731", String(body.handle), 300, 2), region: "JP" }] }),
    "tiktok.profile_region": (body) => (countries[String(body.handle)] ? { handle: body.handle, profileUrl: "", region: countries[String(body.handle)] } : null),
  });
}

const search = (q = "ceramic mugs") => () => [toolCall(`s-${q}`, "search_videos", { platform: "tiktok", query: q })];
const finish = (id: string, listed: [string, string][], extra: Row = {}) => () => [
  toolCall(id, "finish", { answer: "Potters who glaze mugs.", creators: listed.map(([handle, video]) => ({ handle, proof_video_id: video, criteria: [] })), ...extra }),
];
const region = (out: RunOutput, handle: string) => out.answer.creators.find((c) => c.handle === handle)?.criteria.find((k) => k.check?.kind === "proof_region");

async function run(api: ReturnType<typeof tiktok>, script: ConstructorParameters<typeof ScriptedModel>[0], question = US, verifier = verifierSaying("supported")) {
  const llm = new ScriptedModel(script, 0.0002, verifier, undefined, question === TWO_US ? twoUs : undefined);
  return { llm, out: await runAgent(question, { kind: "free" }, services(api.make, llm)) };
}

describe("a country limit is decided on where the creator is based, else on the proof video (2026-12-05 country brief, item 2)", () => {
  it("leaves out a creator with a US proof video based in Canada, tells the model, and names the home country in the close label", async () => {
    const api = tiktok({ amber: "CA", bea: "US" }, [searchRow("721", "amber", 340), searchRow("722", "bea", 410)]);
    const both = finish("f1", [["amber", "721"], ["bea", "722"]]);
    const { llm, out } = await run(api, [search(), both, finish("f2", [["amber", "721"], ["bea", "722"]])], TWO_US);
    const sentBack = JSON.parse(String(llm.requests[2]?.messages.find((m) => m.role === "tool" && m.tool_call_id === "f1")?.content)) as { failed_claims: { claim: string; reason: string }[] };
    expect(sentBack.failed_claims.find((f) => f.claim === "@amber")?.reason).toContain("based in Canada");
    expect(out.answer.creators.map((c) => c.handle)).toEqual(["bea"]);
    expect(region(out, "bea")).toMatchObject({ criterion: "based in the United States", state: "supported", evidenceId: "@bea" });
    expect(out.answer.close?.map((c) => [c.handle, c.missed])).toEqual([["amber", "based in Canada, asked for the United States"]]);
  });

  it("supports a creator whose proof video has no region on the home country", async () => {
    const api = tiktok({ amber: "US" }, [{ ...searchRow("721", "amber", 340), region: null }]);
    const { out } = await run(api, [search(), finish("f", [["amber", "721"]])]);
    expect(region(out, "amber")).toMatchObject({ criterion: "based in the United States", state: "supported" });
  });

  it("falls back to the video's region in the video's words, says so in the limits, and drops the model's own residence caveat", async () => {
    const api = tiktok({}, [searchRow("721", "amber", 340), { ...searchRow("723", "cleo", 200), region: "JP" }]);
    const caveat = "Where these creators live could not be confirmed.";
    const verifier = (req: ChatRequest): string => {
      const body = JSON.parse(String(req.messages[1]?.content)) as { sentences?: { id: string; text: string }[] };
      if (!body.sentences) return verifierSaying("supported")(req);
      return JSON.stringify({ sentences: body.sentences.map((s) => ({ id: s.id, why: "test", kind: s.text === caveat ? "residence" : "shown", names: [] })) });
    };
    const { out } = await run(api, [search(), finish("f", [["amber", "721"]], { limits_note: caveat })], US, verifier);
    expect(region(out, "amber")).toMatchObject({ criterion: "proof video posted from the United States", state: "supported", evidenceId: "721" });
    const limits = toDisplay(out).limitsSentences;
    expect(limits.map((s) => s.text)).toEqual([
      "The creator listed has no known home country, so the country limit was decided on where the proof video was posted.",
      "Searches left out videos posted from outside the United States, so a creator based there who posted from abroad may be missing.",
    ]);
    expect(limits.every((s) => s.label === "limit")).toBe(true);
  });

  it("says nothing about unknown home countries when every listed creator has one", async () => {
    const api = tiktok({ amber: "US" }, [searchRow("721", "amber", 340)]);
    const { out } = await run(api, [search(), finish("f", [["amber", "721"]])]);
    expect(out.answer.limitsNote).not.toContain("home country");
  });

  it("states the rule once in the criteria line while each creator names the fact that decided it", async () => {
    const api = tiktok({ amber: "US" }, [{ ...searchRow("721", "amber", 340), region: null }, searchRow("722", "bea", 410)]);
    const { out } = await run(api, [search(), finish("f", [["amber", "721"], ["bea", "722"]])]);
    expect(out.answer.criteriaLine).toContain(`Checked on every creator: ${RULE}.`);
    expect(region(out, "amber")?.criterion).toBe("based in the United States");
    expect(region(out, "bea")?.criterion).toBe("proof video posted from the United States");
    expect(out.answer.limitsNote).toContain("1 of the 2 creators listed has no known home country; for that creator");
  });

  it("lists a close nominee whose home country shows it meets every limit, its topic checked as a close creator's", async () => {
    const api = tiktok({ amber: "US", bea: "US" }, [searchRow("722", "bea", 410)]);
    const inspect = () => [toolCall("i", "inspect_creator", { handle: "amber" })];
    const named = finish("f", [["bea", "722"]], { close: [{ handle: "amber", proof_video_id: "731", evidence_id: "731" }] });
    const { llm, out } = await run(api, [search(), inspect, named], TWO_US);
    expect(out.answer.creators.map((c) => c.handle)).toEqual(["bea", "amber"]);
    expect(out.answer.close).toEqual([]);
    const amber = out.answer.creators[1]?.criteria ?? [];
    expect(amber.map((k) => [k.criterion, k.state])).toEqual([[TOPIC_CRITERION, "supported"], ["based in the United States", "supported"]]);
    const asked = llm.verifierRequests.map((r) => String(r.messages[1]?.content)).find((c) => c.includes('"items"')) ?? "";
    expect(asked).toContain(`Find 2 US pottery creators`);
  });

  for (const ending of ["a retry that lists fewer creators", "no second finish"] as const) {
    it(`decides the restored earlier finish's limits again on the evidence as it stands (${ending})`, async () => {
      const first = [searchRow("721", "amber", 340), searchRow("722", "bea", 410)];
      const api = tiktok({}, first, [{ ...searchRow("721", "amber", 340), region: "CA" }]);
      const flagged = finish("f1", [["amber", "721"], ["bea", "722"]], { answer: "Potters. One has 721 followers." });
      const end = ending === "no second finish" ? () => ({ content: "Done.", finishReason: "stop" }) : () => [toolCall("f2", "finish", { answer: "Potters." })];
      const { out } = await run(api, [search(), flagged, search("glazed mugs"), end]);
      expect(out.answer.creators.map((c) => c.handle)).toEqual(["bea"]);
      expect(out.answer.excluded.count).toBe(1);
    });
  }

  it("gives the verifier each creator's home country", async () => {
    const api = tiktok({ amber: "US" }, [searchRow("721", "amber", 340)]);
    const { llm } = await run(api, [search(), finish("f", [["amber", "721"]])]);
    expect(llm.verifierRequests.some((r) => String(r.messages[1]?.content).includes('"home_country":"US"'))).toBe(true);
  });

  it("looks up the home country of every listed and close creator when the limit is the question's", async () => {
    const api = tiktok({ amber: "CA", bea: "US" }, [searchRow("722", "bea", 410)]);
    const named = finish("f", [["bea", "722"]], { close: [{ handle: "amber", proof_video_id: "731", evidence_id: "731" }] });
    const { out } = await run(api, [search(), inspect, named]);
    const asked = api.requests.filter((r) => r.endpoint === "tiktok.profile_region").map((r) => r.body.handle);
    expect(asked.sort()).toEqual(["amber", "bea"]);
    expect(region(out, "bea")).toMatchObject({ criterion: "based in the United States", state: "supported" });
  });

  it("looks up the home country when the intake step failed and the finish declares the limit", async () => {
    const api = tiktok({ amber: "CA" }, [searchRow("721", "amber", 340)]);
    const declared = finish("f1", [["amber", "721"]], { checks: [{ kind: "proof_region", value: "US", from: "question" }] });
    const llm = new ScriptedModel([search(), declared, declared], 0.0002, verifierSaying("supported"), undefined, () => "not json");
    const out = await runAgent("Find pottery creators", { kind: "free" }, services(api.make, llm));
    expect(out.intake.status).toBe("failed");
    expect(api.requests.filter((r) => r.endpoint === "tiktok.profile_region").map((r) => r.body.handle)).toEqual(["amber"]);
    expect(out.answer.creators).toEqual([]);
    expect(out.answer.close?.map((c) => [c.handle, c.missed])).toEqual([["amber", "based in Canada, asked for the United States"]]);
  });

  it("accepts a finish whose only creator is a close nominee its home country shows meets every limit", async () => {
    const api = tiktok({ amber: "US" }, []);
    const onlyClose = () => [toolCall("f", "finish", { answer: "", close: [{ handle: "amber", proof_video_id: "731", evidence_id: "731" }] })];
    const { out } = await run(api, [inspect, onlyClose]);
    expect(out.answer.finishedBy).toBe("model");
    expect(out.answer.creators.map((c) => c.handle)).toEqual(["amber"]);
  });

  it("lists a close nominee that meets every limit when no number was asked for and another creator is listed", async () => {
    const api = tiktok({ amber: "US", bea: "US" }, [searchRow("722", "bea", 410)]);
    const named = finish("f", [["bea", "722"]], { close: [{ handle: "amber", proof_video_id: "731", evidence_id: "731" }] });
    const { out } = await run(api, [search(), inspect, named]);
    expect(out.answer.creators.map((c) => c.handle)).toEqual(["bea", "amber"]);
    expect(out.answer.close).toEqual([]);
  });

  it("shows no close match beside an exact creator when no number was asked for", async () => {
    const api = tiktok({ amber: "CA", bea: "US" }, [searchRow("722", "bea", 410)]);
    const named = finish("f", [["bea", "722"]], { close: [{ handle: "amber", proof_video_id: "731", evidence_id: "731" }] });
    const { out } = await run(api, [search(), inspect, named]);
    expect(out.answer.creators.map((c) => c.handle)).toEqual(["bea"]);
    expect(out.answer.close).toEqual([]);
  });

  for (const research of ["no search", "a search that left out no row by region"] as const) {
    it(`says no search left videos out when none did (${research})`, async () => {
      const api = tiktok({ amber: "US" }, [searchRow("721", "amber", 340)]);
      const steps = research === "no search" ? [inspect, finish("f", [["amber", "731"]])] : [search(), finish("f", [["amber", "721"]])];
      const { out } = await run(api, steps);
      expect(out.answer.creators.map((c) => c.handle)).toEqual(["amber"]);
      expect(out.answer.limitsNote).not.toContain("Searches left out");
    });
  }
});

const inspect = () => [toolCall("i", "inspect_creator", { handle: "amber" })];
