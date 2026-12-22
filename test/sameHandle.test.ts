import { describe, expect, it } from "vitest";
import { runAgent } from "../src/agent.ts";
import { toDisplay } from "../src/display/build.ts";
import { revealContact } from "../src/display/reveal.ts";
import { settleSections } from "../src/finish/sections.ts";
import { textProblems } from "../src/finish/textClaims.ts";
import type { ChatRequest } from "../src/llm.ts";
import type { RunOutput } from "../src/trace.ts";
import { DAY, fakeAnyApi, NOW_SEC, postRow, proposeLimitsOn, ScriptedModel, searchRow, services, toolCall, verifierSaying } from "./fakes.ts";

const REEL = "DXHRGxvzdVo";
const reel = (shortcode: string, username: string) => ({ shortcode, username, caption: "ceramics reel", views: 5000, likes: 10, createdUtc: NOW_SEC - 2 * DAY, durationSeconds: 10 });

/** @naoki on both networks: two people, with different profiles, contacts and home countries. */
function naokiTwice(igCountry: string) {
  return fakeAnyApi({
    "tiktok.search_keyword": () => ({ videos: [searchRow("701", "naoki", 340, "pottery mugs")] }),
    "tiktok.profile": (body) => ({ handle: body.handle, followers: 900, bio: "pottery | tt@example.com | IG: @naoki.clay" }),
    "tiktok.profile_videos": (body) => ({ videos: [postRow("731", String(body.handle), 300, 2)] }),
    "tiktok.profile_region": (body) => ({ handle: body.handle, region: "US" }),
    "instagram.reels_search": () => ({ reels: [reel(REEL, "naoki")] }),
    "instagram.profile": (body) => ({ handle: body.handle, followers: 50_000, bio: "ceramics | ig@example.com", externalUrl: "https://www.instagram.com/naoki/" }),
    "instagram.account_about": (body) => ({ username: body.handle, country: igCountry }),
  });
}

const search = () => [toolCall("t", "search_videos", { platform: "tiktok", query: "pottery" }), toolCall("i", "search_videos", { platform: "instagram", query: "pottery" })];
const finish = (sections: { kind: string; members: string[] }[]) => () => [
  toolCall("f", "finish", {
    answer: "Potters.",
    creators: [
      { handle: "naoki", proof_video_id: "701", criteria: [{ criterion: "Makes pottery mugs", state: "supported", evidence_id: "701" }] },
      { handle: "naoki", platform: "instagram", proof_video_id: `reel:${REEL}`, criteria: [{ criterion: "Makes ceramics", state: "supported", evidence_id: "ig:@naoki" }] },
    ],
    sections: sections.map((s) => ({ ...s, heading: "Potters", reason: "" })),
  }),
];

const subjects = (requests: ChatRequest[]) => {
  const body = requests.map((r) => String(r.messages[1]?.content)).find((c) => c.includes('"items"')) ?? "{}";
  return (JSON.parse(body) as { subjects: { creators: Record<string, unknown>[] } }).subjects.creators;
};

describe("one handle on TikTok and Instagram is two creators, end to end", () => {
  it("keeps profiles, follower counts, home countries, verification subjects, close matches and Reveals apart", async () => {
    const api = naokiTwice("Canada");
    const intake = () => JSON.stringify({ checks: [{ kind: "proof_region", value: "US", quote: "US" }], wanted: { value: 2, quote: "2 US pottery creators" } });
    const both = finish([{ kind: "best", members: ["tt:@naoki"] }, { kind: "group", members: ["ig:@naoki"] }]);
    const llm = new ScriptedModel([search, both, both], 0.0002, verifierSaying("supported"), undefined, intake);
    const out = await runAgent("Find 2 US pottery creators on TikTok and Instagram", { kind: "free" }, services(api.make, llm));
    expect(out.answer.creators.map((c) => [c.platform, c.handle, c.followers, c.homeCountry, c.profileUrl])).toEqual([["tiktok", "naoki", 900, "US", "https://www.tiktok.com/@naoki"]]);
    expect(out.answer.close?.map((c) => [c.platform, c.handle, c.followers, c.homeCountry, c.missed])).toEqual([["instagram", "naoki", 50_000, "CA", "based in Canada, asked for the United States"]]);
    expect(subjects(llm.verifierRequests).map((c) => [c.handle, c.platform, c.followers, c.home_country])).toEqual([
      ["@naoki", "tiktok", 900, "US"],
      ["ig:@naoki", "instagram", 50_000, "CA"],
    ]);
    const display = toDisplay(out);
    expect(display.creators.map((c) => [c.platform, c.followers, c.hasPublicEmail])).toEqual([["tiktok", 900, true]]);
    expect(display.close?.map((c) => [c.platform, c.followers, c.hasPublicEmail, c.hasPublicContact])).toEqual([["instagram", 50_000, true, true]]);
    expect(revealContact(out, "naoki", "tiktok")).toEqual({ handle: "naoki", email: "tt@example.com", linkInBio: null, instagram: "naoki.clay" });
    expect(revealContact(out, "naoki", "instagram")).toEqual({ handle: "naoki", email: "ig@example.com", linkInBio: null, instagram: null });
  });

  it("keeps the two in their own sections, in the order the finish gives", async () => {
    const api = naokiTwice("United States");
    const llm = new ScriptedModel([search, finish([{ kind: "best", members: ["ig:@naoki"] }, { kind: "group", members: ["tt:@naoki"] }])], 0.0002, verifierSaying("supported"), undefined, proposeLimitsOn(null));
    const out = await runAgent("Find pottery creators", { kind: "free" }, services(api.make, llm));
    expect(out.answer.sections.map((s) => [s.kind, s.keys])).toEqual([
      ["best", ["instagram:naoki"]],
      ["group", ["tiktok:naoki"]],
    ]);
    expect(toDisplay(out).sections.map((s) => [s.kind, s.creators.map((c) => [c.platform, c.followers])])).toEqual([
      ["best", [["instagram", 50_000]]],
      ["group", [["tiktok", 900]]],
    ]);
  });

  it("places a bare @handle only when one creator of the answer has it", () => {
    const scope = { creators: ["tiktok:naoki", "instagram:naoki", "tiktok:amber"], videoIds: new Set<string>() };
    const settled = settleSections([{ kind: "best", heading: "B", reason: "", members: ["@naoki", "@amber"] }], scope);
    expect(settled.map((s) => s.keys)).toEqual([["tiktok:amber"], ["tiktok:naoki", "instagram:naoki"]]);
  });

  it("never reveals a TikTok creator's contacts, saved under the bare handle, for an Instagram creator of that handle", () => {
    const run = { contacts: { naoki: [{ kind: "email", value: "tt@example.com", source: "bio" }] } } as unknown as RunOutput;
    expect(revealContact(run, "naoki")).toMatchObject({ email: "tt@example.com" });
    expect(revealContact(run, "naoki", "instagram")).toEqual({ handle: "naoki", email: null, linkInBio: null, instagram: null });
  });
});

describe("Instagram handles TikTok's rules would refuse", () => {
  const LONG = "abcdefghijklmnopqrstuvwxyz1234";

  it("are creators in free text, not figures or unknown names", () => {
    const rules = { handles: new Set([LONG, "gram", "my", "a"]), text: "", figures: { stated: new Set<number>(), counted: [] } };
    expect(textProblems(`@${LONG}, @gram, @my and @a glaze mugs.`, rules)).toEqual({ figures: [], handles: [] });
  });

  it("pass the finish's checks, the sentence check and the display", async () => {
    const api = fakeAnyApi({
      "instagram.reels_search": () => ({ reels: [reel("DXlong0001", LONG), reel("DXgram0001", "gram"), reel("DXmy000001", "my")] }),
      "instagram.profile": (body) => ({ handle: body.handle, followers: 700, bio: "clay" }),
      "instagram.user_reels": () => ({ reels: [] }),
    });
    const listed = [
      [LONG, "DXlong0001"],
      ["gram", "DXgram0001"],
      ["my", "DXmy000001"],
    ];
    const done = () => [
      toolCall("f", "finish", {
        answer: "Potters on the wheel.",
        creators: listed.map(([handle, id]) => ({ handle, proof_video_id: `reel:${id}`, criteria: [{ criterion: "Makes ceramics", state: "supported", evidence_id: `reel:${id}` }] })),
        sections: [
          { kind: "best", heading: "Bowls", reason: `@${LONG} throws bowls.`, members: [`@${LONG}`] },
          { kind: "group", heading: "Mugs", reason: "@gram and @my glaze mugs.", members: ["@gram", "@my"] },
        ],
      }),
    ];
    const llm = new ScriptedModel([() => [toolCall("s", "search_videos", { query: "pottery" }), toolCall("i", "inspect_creator", { handle: LONG })], done], 0.0002, verifierSaying("supported"));
    const out = await runAgent("Find Instagram pottery creators", { kind: "free" }, services(api.make, llm));
    expect(out.answer.droppedClaims).toEqual([]);
    const sentenceAbout = llm.verifierRequests.map((r) => String(r.messages[1]?.content)).find((c) => c.includes('"sentences"')) ?? "";
    expect(sentenceAbout).toContain(`"about":["@${LONG}"]`);
    const display = toDisplay(out);
    expect(display.creators.map((c) => c.handle)).toEqual([LONG, "gram", "my"]);
    expect(display.sections.map((s) => [s.reason, s.creators.map((c) => c.handle)])).toEqual([
      [`@${LONG} throws bowls.`, [LONG]],
      ["@gram and @my glaze mugs.", ["gram", "my"]],
    ]);
    expect(display.steps.find((s) => s.kind === "creator")).toMatchObject({ label: `Looked at Instagram creator @${LONG}`, handle: LONG });
  });
});

/** A record as runs saved before Instagram hold it: no platform anywhere, sections by handle only. */
function savedBeforeInstagram(run: RunOutput): RunOutput {
  return JSON.parse(JSON.stringify(run), (key, value: unknown) => (key === "platform" || key === "keys" || key === "notFoundByPlatform" ? undefined : value)) as RunOutput;
}

describe("a run saved before Instagram", () => {
  it("shows and reveals exactly as the same run with platforms does", async () => {
    const api = naokiTwice("United States");
    const script = [() => [toolCall("t", "search_videos", { query: "pottery" })], () => [toolCall("f", "finish", { answer: "A potter.", creators: [{ handle: "naoki", proof_video_id: "701", criteria: [] }] })]];
    const out = await runAgent("Find pottery creators", { kind: "free" }, services(api.make, new ScriptedModel(script, 0.0002, verifierSaying("supported"))));
    const saved = savedBeforeInstagram(out);
    expect(JSON.stringify(saved)).not.toMatch(/"platform"|"keys"/);
    const { notFoundByPlatform, ...current } = toDisplay(out);
    expect(notFoundByPlatform).toEqual([]);
    expect(toDisplay(saved)).toEqual(current);
    expect(revealContact(saved, "naoki")).toEqual(revealContact(out, "naoki", "tiktok"));
    expect(revealContact(saved, "naoki")).toMatchObject({ email: "tt@example.com", instagram: "naoki.clay" });
  });
});
