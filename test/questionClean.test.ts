import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent.ts";
import { stripContacts } from "../src/contacts.ts";
import { toDisplay } from "../src/display/build.ts";
import { gateCleaner } from "../src/display/clean.ts";
import type { ChatRequest } from "../src/llm.ts";
import { fakeAnyApi, ScriptedModel, services, toolCall } from "./fakes.ts";

/** The question as stored, as the model was sent it, and as shown; `gate` is the contact scan's reply. */
async function shown(question: string, gate?: (req: ChatRequest) => string) {
  const api = fakeAnyApi({});
  const model = new ScriptedModel([() => [toolCall("f", "finish", { answer: "None." })]], 0.0002, undefined, gate);
  const out = await runAgent(question, { kind: "free" }, services(api.make, model));
  return { answer: out.answer.question, display: toDisplay(out).question, prompt: JSON.stringify(model.requests[0]?.messages) };
}

describe("the user's question keeps a network named before its topic (Phase 2 review, 2026-12-06)", () => {
  it.each(["Find Instagram pottery creators", "Best Instagram matcha influencers"])("%j stays as asked", async (question) => {
    expect(await shown(question)).toMatchObject({ answer: question, display: question });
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

describe("the user's question keeps the reel it asks about", () => {
  const LINK = "https://www.instagram.com/reel/DXHRGxvzdVo/";

  it("keeps a reel:<shortcode> id whole and still removes a phone number beside it", async () => {
    const { answer, display, prompt } = await shown("Explain reel:DX-1234567 or call +1 555 010 0199");
    expect(answer).toBe("Explain reel:DX-1234567 or call [removed]");
    expect(display).toBe(answer);
    expect(prompt).toContain("Explain reel:DX-1234567 or call [removed]");
  });

  it("keeps a reel link in the question when the contact scan names it, and removes it anywhere else", async () => {
    const scan = (req: ChatRequest): string => {
      const strings = (JSON.parse(String(req.messages[1]?.content)) as { strings: { index: number; text: string }[] }).strings;
      return JSON.stringify({ found: strings.filter((t) => t.text.includes(LINK)).map((t) => ({ index: t.index, span: LINK })) });
    };
    const { display } = await shown(`Explain ${LINK}`, scan);
    expect(display).toBe(`Explain ${LINK}`);
    const clean = gateCleaner({ path: "model", reason: null, removed: [LINK, "amber dot pots"], call: null }, new Set());
    expect(clean("question", `Explain ${LINK} or write amber dot pots`)).toBe(`Explain ${LINK} or write [removed]`);
    expect(clean("model", `See ${LINK}`)).toBe("See [removed]");
  });
});
