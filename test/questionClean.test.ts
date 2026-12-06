import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent.ts";
import { stripContacts } from "../src/contacts.ts";
import { toDisplay } from "../src/display/build.ts";
import { fakeAnyApi, ScriptedModel, services, toolCall } from "./fakes.ts";

async function shown(question: string) {
  const api = fakeAnyApi({});
  const out = await runAgent(question, { kind: "free" }, services(api.make, new ScriptedModel([() => [toolCall("f", "finish", { answer: "None." })]])));
  return { answer: out.answer.question, display: toDisplay(out).question };
}

describe("the user's question keeps a network named before its topic (Phase 2 review, 2026-12-06)", () => {
  it.each(["Find Instagram pottery creators", "Best Instagram matcha influencers"])("%j stays as asked", async (question) => {
    expect(await shown(question)).toEqual({ answer: question, display: question });
  });

  it("still removes an email and a handle given with a colon from the question", async () => {
    const { answer, display } = await shown("Email a@b.com or IG: @amber about Instagram pottery");
    for (const text of [answer, display]) {
      expect(text).not.toContain("a@b.com");
      expect(text).not.toContain("amber");
      expect(text).toContain("Instagram pottery");
    }
  });

  it("reads a network's name and a bare word as a handle everywhere else", () => {
    expect(stripContacts("Instagram ambercreates", "user").clean).toBe("[removed]");
    expect(stripContacts("Instagram ambercreates", "user", undefined, { bareNetworkHandles: false }).clean).toBe("Instagram ambercreates");
  });
});
