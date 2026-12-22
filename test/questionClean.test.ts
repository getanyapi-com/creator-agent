import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent.ts";
import { askedNames, stripContacts } from "../src/contacts.ts";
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

  it("reads a network's name and a bare word as a handle in scraped text, and in the run's own only when written like one", () => {
    expect(stripContacts("Instagram ambercreates").clean).toBe("[removed]");
    expect(stripContacts("Instagram amber.creates", "user").clean).toBe("[removed]");
    for (const text of ["The Instagram sweep found few.", "Instagram affiliates.", "Instagram 10k accounts"]) expect(stripContacts(text, "user").clean).toBe(text);
  });
});

describe("the user's question keeps the account, brand or website it asks about (audit of 2026-12-21, finding 3)", () => {
  /** The contact scan at its strictest: it names every handle and web address it is shown. */
  const strictest = (req: ChatRequest): string => {
    const strings = (JSON.parse(String(req.messages[1]?.content)) as { strings: { index: number; text: string }[] }).strings;
    const spans = /(?:\b(?:ig|tt):)?@[\w.]+\w(?: on Instagram)?|(?:https:\/\/)?(?:[\w-]+\.)+com(?:\/\w+)?/g;
    return JSON.stringify({ found: strings.flatMap((s) => [...s.text.matchAll(spans)].map((m) => ({ index: s.index, span: m[0] }))) });
  };

  it.each([
    "Why can't this account break 50k views? instagram.com/hevyapp",
    "why is https://www.instagram.com/hevyapp/ stuck",
    "why is @hevyapp on Instagram stuck at 20k views",
    "compare ig @hevyapp and ig @fitbod",
    "find accounts like IG: hevyapp",
    "find creators for mybrand.com",
    "who should promote https://www.mybrand.com/products/1234567890 to runners?",
    "find YouTube creators like @mkbhd",
  ])("%j reaches the model and the page as asked, whatever the scan names", async (question) => {
    const { answer, display, prompt } = await shown(question, strictest);
    expect([answer, display]).toEqual([question, question]);
    expect(prompt).toContain(question);
  });

  it.each([
    ["Email a@b.com about mybrand.com", "Email [removed] about mybrand.com"],
    ["reach jane at mybrand dot com or +1 555 010 0199", "reach [removed] or [removed]"],
    ["write to telegram @janestudio or snap: janestudio", "write to [removed] or [removed]"],
    ["is linktr.ee/jane or wa.me/15550100199 hers", "is [removed] or [removed] hers"],
  ])("%j still loses what reaches a person", async (question, kept) => {
    expect(await shown(question)).toMatchObject({ answer: kept, display: kept });
  });

  it("lets the answer name them back, and nothing else like them", () => {
    const names = askedNames("does @hevyapp on Instagram fit mybrand.com? see instagram.com/fitbod");
    const say = (text: string): string => gateCleaner({ path: "model", reason: null, removed: ["ig:@hevyapp", "@fitbod on Instagram", "mybrand.com", "other.com"], call: null }, names)("model", text) ?? "";
    expect(say("ig:@hevyapp fits mybrand.com better than @fitbod on Instagram.")).toBe("@hevyapp fits mybrand.com better than @fitbod on Instagram.");
    expect(say("See other.com or ig:@jane for more")).toBe("See [removed] or [removed] for more");
    expect(say("Write to jane@mybrand.com.")).toBe("Write to [removed].");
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
