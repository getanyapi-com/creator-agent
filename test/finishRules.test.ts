import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent.ts";
import { closingHoldUsd } from "../src/closing.ts";
import { toDisplay } from "../src/display/build.ts";
import { NARRATIVE_UNCHECKED } from "../src/finish/narrative.ts";
import { splitSentences, textProblems } from "../src/finish/textClaims.ts";
import type { ChatRequest } from "../src/llm.ts";
import { MAX_TURNS } from "../src/prompt.ts";
import { fakeAnyApi, GATE, ScriptedModel, searchRow, services, toolCall, VERIFIER } from "./fakes.ts";

const api = () => fakeAnyApi({ "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340, "A ceramic mug being glazed.")], nextCursor: null }) });
const search = toolCall("s", "search_videos", { query: "ceramic mugs" });
const finish = (args: Record<string, unknown>) => toolCall("f", "finish", args);

/** A verifier that gives each sentence the kind and names in `kinds` (by sentence text) and each claim `claim`. */
function verifier(kinds: Record<string, { kind: string; names?: string[]; instead?: string }>, claim = "supported"): (req: ChatRequest) => string {
  return (req) => {
    const body = JSON.parse(String(req.messages[1]?.content)) as { items?: { id: string }[]; sentences?: { id: string; text: string }[] };
    if (body.sentences) return JSON.stringify({ sentences: body.sentences.map((s) => ({ id: s.id, why: "t", kind: kinds[s.text]?.kind ?? "shown", names: kinds[s.text]?.names ?? [], instead: kinds[s.text]?.instead ?? "" })) });
    return JSON.stringify({ verdicts: (body.items ?? []).map((i) => ({ id: i.id, why: "t", answer: claim })) });
  };
}

async function answer(args: Record<string, unknown>, reply: (req: ChatRequest) => string, question = "Find pottery creators") {
  const model = new ScriptedModel([() => [search], () => [finish(args)]], 0.0002, reply);
  return runAgent(question, { kind: "free" }, services(api().make, model));
}

describe("narrative text is verified sentence by sentence (round 4, B1)", () => {
  const unproven = { answer: "@amber is a licensed surgeon who cures eczema.", videos: [{ video_id: "721", note: "This video proves the cream cures eczema." }], assumptions: ["Marlow Finch is a dermatologist on TikTok."] };

  it("drops a sentence the evidence does not show, and one naming a person without an @handle", async () => {
    const out = await answer(unproven, verifier({ "@amber is a licensed surgeon who cures eczema.": { kind: "not_shown" }, "This video proves the cream cures eczema.": { kind: "not_shown" }, "Marlow Finch is a dermatologist on TikTok.": { kind: "assumption", names: ["Marlow Finch"] } }));
    expect(out.answer.directAnswer).not.toContain("licensed surgeon");
    expect(out.answer.videos[0]?.note).toBeNull();
    expect(out.answer.assumptions).toEqual([]);
    expect(out.answer.droppedClaims.map((d) => d.reason)).toEqual(expect.arrayContaining([expect.stringContaining("evidence does not show"), expect.stringContaining("Marlow Finch, whom the evidence does not")]));
  });

  it("keeps a name the question gives, and statements about limits and assumptions, labelled as such", async () => {
    const args = { answer: "No video names the app. I read a mug video as pottery.", assumptions: ["Marlow Finch is a dermatologist on TikTok."] };
    const kinds = { "No video names the app.": { kind: "limit" }, "I read a mug video as pottery.": { kind: "assumption" }, "Marlow Finch is a dermatologist on TikTok.": { kind: "assumption", names: ["Marlow Finch"] } };
    const out = await answer(args, verifier(kinds), "Is Marlow Finch on TikTok?");
    expect(out.answer.assumptions).toEqual(["Marlow Finch is a dermatologist on TikTok."]);
    expect(toDisplay(out).answer).toEqual([
      { text: "No video names the app.", label: "limit" },
      { text: "I read a mug video as pottery.", label: "assumption" },
    ]);
  });

  // 27 sentences in five of 33 answers were cut for "naming someone without an @handle" (audit of 2026-12-21).
  it("keeps a sentence whatever the verifier lists as its names, when it wrote them as @handles or the evidence holds them", async () => {
    const args = { answer: "@amber glazes a ceramic mug. The Ceramic Mug trend is back. Amber films it herself.", videos: [{ video_id: "721", note: "Shows a mug." }] };
    const kinds = { "@amber glazes a ceramic mug.": { kind: "shown", names: ["amber", "@amber"] }, "The Ceramic Mug trend is back.": { kind: "shown", names: ["Ceramic Mug"] }, "Amber films it herself.": { kind: "shown", names: ["Amber"] }, "Shows a mug.": { kind: "shown", names: ["@basil"] } };
    const out = await answer(args, verifier(kinds));
    expect(out.answer.directAnswer).toBe(args.answer);
    expect(out.answer.videos[0]?.note).toBe("Shows a mug.");
  });

  it("puts the checker's own version in the place of a sentence the evidence does not show, once that one passes too", async () => {
    const args = { answer: "Two things stand out. @amber glazes mugs for a living.", videos: [{ video_id: "721", note: "The best mug video of the year." }], assumptions: ["@amber sells 9,000 mugs."] };
    const kinds = {
      "@amber glazes mugs for a living.": { kind: "not_shown", instead: "@amber glazes a mug." },
      "The best mug video of the year.": { kind: "not_shown", instead: "The best mug video." },
      "The best mug video.": { kind: "not_shown", instead: "A mug video." },
      "@amber sells 9,000 mugs.": { kind: "not_shown", instead: "@amber sells 8,000 mugs." },
    };
    const out = await answer(args, verifier(kinds));
    expect(toDisplay(out).answer).toEqual([{ text: "Two things stand out.", label: "fact" }, { text: "@amber glazes a mug.", label: "fact" }]);
    // One more reading each, never a third version; a version with a number nobody holds is not even read.
    expect(out.answer.videos[0]?.note).toBeNull();
    expect(out.answer.assumptions).toEqual([]);
    expect(out.answer.droppedClaims.map((d) => d.reason)).toContain('the evidence does not show it; now "@amber glazes a mug."');
  });

  it("says the text could not be checked, and keeps none of it, when the verifier's reply cannot be read", async () => {
    const out = await answer(unproven, () => "not json");
    expect(out.answer.directAnswer).toBe(NARRATIVE_UNCHECKED);
    expect(out.answer.assumptions).toEqual([]);
  });
});

describe("an answer keeps the lines it was written in (audit of 2026-12-21: five ideas came out as one paragraph)", () => {
  it("starts a sentence of its own at each line, and ends none after a list's number or an abbreviation", () => {
    expect(splitSentences("Three ideas:\n\n1. Pour it slowly. End on the flame.\n2. Show e.g. a repair vs. a new one!\n- Pack an order")).toEqual([
      "Three ideas:", "\n1. Pour it slowly.", "End on the flame.", "\n2. Show e.g. a repair vs. a new one!", "\n- Pack an order",
    ]);
  });

  it("shows them so when a line between them is cut", async () => {
    const out = await answer({ answer: "Two ideas:\n- Film the glaze.\n- Film the surgeon.\n- Film the kiln." }, verifier({ "\n- Film the surgeon.": { kind: "not_shown" } }));
    expect(toDisplay(out).answer.map((s) => s.text)).toEqual(["Two ideas:", "\n- Film the glaze.", "\n- Film the kiln."]);
  });
});

describe("numbers in free text come from the evidence (round 4, B2; audit of 2026-12-21)", () => {
  /** Somebody said $250 and 40k; the evidence counts 1,201,334 views, 181.9 times usual, 3.5 posts a week and 38 days ago. */
  const rules = { handles: new Set(["amber"]), text: "", figures: { stated: new Set([250, 40_000]), counted: [1_201_334, 181.9, 3.5, 38] } };
  it.each([
    ["@amber has ٣٤٠٠ followers.", ["3400"]],
    ["It got 1.3M views, or 1,201,335.", ["1.3M", "1,201,335"]],
    ["She charges $300, not $20.", ["$300", "$20"]],
    ["About 60% of them are women.", ["60"]],
    ["See 7687877955111947551.", ["7687877955111947551"]],
  ])("finds the made-up numbers in %j", (text, figures) => {
    expect(textProblems(text, rules).figures).toEqual(figures);
  });
  it.each([
    "It got 1.2M views, 1,201,334 to be exact, 182x her usual.",
    "She charges $250 for 40k followers, or 40,000.",
    "Two of the 12 post 3.5 times a week, 38 days ago in 2026.",
    "Rates per 1,000 followers for the GPT-4o and Gen2 crowd.",
  ])("finds none in %j", (text) => {
    expect(textProblems(text, rules).figures).toEqual([]);
  });
});

describe("intake, holds and finishes", () => {
  it("never throws on a question it cannot decode (round 4, B4)", async () => {
    const model = new ScriptedModel([() => [finish({ answer: "Done." })]]);
    const out = await runAgent("Find creators mentioning &#x110000;", { kind: "free" }, services(api().make, model));
    expect(out.answer.question).toBe("Find creators mentioning �");
  });

  it("keeps the closing calls' hold from every agent call (round 4, B5)", async () => {
    const base = services(api().make, new ScriptedModel([() => [search]]));
    const hold = closingHoldUsd(base.modelPrices, VERIFIER, GATE);
    const model = new ScriptedModel([() => [search]]);
    const out = await runAgent("q", { kind: "wallet", budgetUsd: hold * 1.0001 }, { ...base, llm: model });
    expect(model.requests).toHaveLength(0);
    expect(out.answer.finishedBy).toBe("forced");
    expect(model.gateRequests).toHaveLength(1);
  });

  it("rejects an empty finish like any failed one, and forces a finish when it is the last word (round 4, B6)", async () => {
    const recovered = new ScriptedModel([() => [search], () => [finish({})], () => [finish({ answer: "A mug glazer." })]]);
    const ok = await runAgent("q", { kind: "free" }, services(api().make, recovered));
    expect(ok.answer).toMatchObject({ finishedBy: "model", directAnswer: "A mug glazer." });
    const stuck = new ScriptedModel([() => [finish({})]]);
    const out = await runAgent("q", { kind: "free" }, services(api().make, stuck));
    expect(stuck.requests).toHaveLength(MAX_TURNS);
    expect(out.answer.finishedBy).toBe("forced");
  });
});

describe("verifier parsing (round 4, B7)", () => {
  const claim = (state: string) => ({ answer: "A mug.", creators: [{ handle: "amber", proof_video_id: "721", criteria: [{ criterion: "shows pottery", state, evidence_id: "721" }] }], checks: [{ kind: "proof_views_at_least", value: 300, from: "question" }] });
  const reply = (verdicts: string) => (req: ChatRequest) => (String(req.messages[1]?.content).includes('"sentences"') ? verifier({})(req) : verdicts);

  it("uses no verdict at all when any entry is malformed", async () => {
    const out = await answer(claim("supported"), reply('{"verdicts":[{"id":"c0.0","answer":"supported"},null]}'));
    expect(out.answer.creators[0]?.criteria[0]?.state).toBe("unknown");
  });

  it("makes a supported claim unknown when the verifier contradicts it, and leaves the code's own checks alone", async () => {
    const out = await answer(claim("supported"), verifier({}, "contradicted"));
    const [content, check] = out.answer.creators[0]?.criteria ?? [];
    expect(content?.state).toBe("unknown");
    expect(check).toMatchObject({ state: "supported", check: { kind: "proof_views_at_least" } });
  });
});
