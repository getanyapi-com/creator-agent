import { describe, expect, it } from "vitest";
import { scanForContacts } from "../bench/score/contactDetector.ts";
import { runAgent } from "../src/agent.ts";
import { MemoryContactStore } from "../src/contactStore.ts";
import { toDisplay } from "../src/display/build.ts";
import { instagramFromLink, instagramFromMention } from "../src/display/instagram.ts";
import { revealContact } from "../src/display/reveal.ts";
import { toCreatorRow, toVideoRow } from "../src/ingest.ts";
import type { RunOutput } from "../src/trace.ts";
import { fakeAnyApi, postRow, ScriptedModel, searchRow, services, toolCall, verifierSaying } from "./fakes.ts";

/** What a Reveal gives for @amber with this profile, and with these captions seen too. */
function revealed(profile: { bio?: string; externalUrl?: string }, captions: string[] = []) {
  const contacts = new MemoryContactStore();
  captions.forEach((caption, i) => toVideoRow(searchRow(String(i + 1), "amber", 100, caption), null, contacts));
  const row = toCreatorRow({ handle: "amber", followers: 900, ...profile }, "amber", contacts, []);
  const contact = revealContact({ contacts: contacts.snapshot() } as RunOutput, "amber");
  return { contact, hasPublicEmail: row?.hasPublicEmail, bio: row?.bio };
}

describe("a Reveal's contact details, read only from the bio and the profile link", () => {
  it("gives the email, the profile link as the link in bio, and the Instagram handle the bio names", () => {
    const { contact, hasPublicEmail } = revealed({ bio: "potter | IG: @Amber.Pots | amber (at) example (dot) com", externalUrl: "https://example.com/amber" });
    expect(contact).toEqual({ handle: "amber", email: "amber@example.com", linkInBio: "https://example.com/amber", instagram: "amber.pots" });
    expect(hasPublicEmail).toBe(true);
  });

  it("keeps any http(s) profile link as the link in bio, and counts a mailto profile link as the public email", () => {
    for (const link of ["https://xn--80ak6aa92e.example/a", "http://localhost:3000/a", "https://192.168.0.1/a"]) expect(revealed({ externalUrl: link }).contact.linkInBio).toBe(link);
    const mail = revealed({ externalUrl: "mailto:amber@example.com" });
    expect(mail.contact).toMatchObject({ email: "amber@example.com", linkInBio: null });
    expect(mail.hasPublicEmail).toBe(true);
  });

  it("takes the Instagram handle from an instagram.com profile link and does not repeat it as the link in bio", () => {
    expect(revealed({ externalUrl: "https://www.instagram.com/amber.pots/" }).contact).toMatchObject({ instagram: "amber.pots", linkInBio: null });
  });

  it("falls back to a link written in the bio: with https or www., or on a known link-in-bio host, never a TikTok page", () => {
    expect(revealed({ bio: "shop linktr.ee/example-creator" }).contact.linkInBio).toBe("https://linktr.ee/example-creator");
    expect(revealed({ bio: "shop www.example.com/mugs" }).contact.linkInBio).toBe("https://www.example.com/mugs");
    expect(revealed({ bio: "shop example.com" }).contact.linkInBio).toBeNull();
    expect(revealed({ bio: "more at https://www.tiktok.com/@other" }).contact.linkInBio).toBeNull();
  });

  it("never offers a contact found in a caption, and a caption email is no public email", () => {
    const { contact, hasPublicEmail } = revealed({ bio: "potter" }, ["mugs, write to shop@example.com, IG: @shopper, https://example.com/x"]);
    expect(contact).toEqual({ handle: "amber", email: null, linkInBio: null, instagram: null });
    expect(hasPublicEmail).toBe(false);
  });

  it.each([
    ["IG: @_amber", "_amber"],
    ["IG: amber.pots", "amber.pots"],
    ["Instagram amber.pots", "amber.pots"],
    ["DM amber.pots on IG", "amber.pots"],
    ["IG: instagram.com/amber", "amber"],
    ["Instagram: https://instagram.com/amber", "amber"],
    ["IG: instagram.com", null],
    ["follow instagram.com/amber", "amber"],
    ["IG: example.com", null],
    ["IG: linktr.ee", null],
  ])("bio %s gives Instagram %s and keeps none of it in the bio", (bio, instagram) => {
    const got = revealed({ bio: `potter | ${bio}` });
    expect(got.contact.instagram).toBe(instagram);
    expect(got.bio).toMatch(/^potter \| (?:IG: |Instagram: |follow )?\[removed\]$/);
  });

  it("removes a whole address after a network's name, its path included", () => {
    for (const [bio, clean] of [["IG: example.com/shop", "IG: [removed]"], ["IG: instagram.com/amber", "IG: [removed]"], ["Instagram amber.pots/x", "Instagram [removed]"], ["DM linktr.ee/amber on IG", "DM [removed] on IG"]]) expect(revealed({ bio }).bio).toBe(clean);
    expect(revealed({ bio: "IG: example.com/shop" }).contact.instagram).toBeNull();
  });

  it("reads a profile link to a handle starting with an underscore", () => {
    expect(revealed({ externalUrl: "https://instagram.com/_amber/" }).contact).toMatchObject({ instagram: "_amber", linkInBio: null });
  });

  it("keeps a profile link whole, an email in its query included", () => {
    const got = revealed({ externalUrl: "https://example.com/shop?email=amber@example.com" });
    expect(got.contact).toMatchObject({ linkInBio: "https://example.com/shop?email=amber@example.com", email: null });
    expect(revealed({ externalUrl: "amber@example.com" }).contact).toMatchObject({ email: "amber@example.com", linkInBio: null });
  });

  it("never turns a script or data address into a link in bio", () => {
    for (const externalUrl of ["javascript:alert(1)", "data:text/html,<b>x</b>", "JaVaScRiPt:alert(1)"]) expect(revealed({ externalUrl }).contact.linkInBio).toBeNull();
  });
});

describe("reading a linked Instagram handle strictly", () => {
  it.each([
    ["IG: @amber.pots", "amber.pots"],
    ["Instagram ambercreates", "ambercreates"],
    ["insta @Amber_Pots", "amber_pots"],
    ["@amberpots on instagram", "amberpots"],
    ["ig: gram", null],
    ["insta: reels", null],
    ["IG: @amber..pots", null],
    ["IG: @.amber", null],
    ["IG: @amber.", null],
    ["IG: @_amber", "_amber"],
    ["snapchat: @amberpots", null],
  ])("%s gives %s", (mention, handle) => expect(instagramFromMention(mention)).toBe(handle));

  it.each([
    ["https://www.instagram.com/amber.pots/", "amber.pots"],
    ["instagram.com/Amber", "amber"],
    ["https://instagram.com/_amber/", "_amber"],
    ["https://www.instagram.com/p/abc123/", null],
    ["https://www.instagram.com/reel/abc123/", null],
    ["https://instagram.com.example.com/amber", null],
    ["javascript:alert(1)//instagram.com/amber", null],
  ])("%s gives %s", (link, handle) => expect(instagramFromLink(link)).toBe(handle));
});

describe("the display object never carries a revealed contact", () => {
  it("says a Reveal has contact details without holding any of them", async () => {
    const api = fakeAnyApi({
      "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340, "Glazing a mug, my pottery studio")], nextCursor: null }),
      "tiktok.profile": (body) => ({ handle: body.handle, followers: 812, bio: "potter | IG: @amber.pots | linktr.ee/example-creator", externalUrl: "https://example.com/amber-shop" }),
      "tiktok.profile_videos": (body) => ({ videos: [postRow("722", String(body.handle), 300, 2)] }),
    });
    const finish = toolCall("f1", "finish", { answer: "@amber glazes mugs.", creators: [{ handle: "amber", proof_video_id: "721", criteria: [{ criterion: "makes pottery", state: "supported", evidence_id: "721" }] }] });
    const model = new ScriptedModel([() => [toolCall("s1", "search_videos", { query: "pottery" }), toolCall("i1", "inspect_creator", { handle: "amber" })], () => [finish]], 0.0002, verifierSaying("supported"));
    const out = await runAgent("Find pottery creators", { kind: "free" }, services(api.make, model));
    const display = toDisplay(out);
    expect(display.creators.map((c) => [c.handle, c.hasPublicEmail, c.hasPublicContact])).toEqual([["amber", false, true]]);
    expect(revealContact(out, "amber")).toEqual({ handle: "amber", email: null, linkInBio: "https://example.com/amber-shop", instagram: "amber.pots" });
    const text = JSON.stringify(display);
    for (const leak of ["amber.pots", "amber-shop", "linktr.ee", "example-creator"]) expect(text).not.toContain(leak);
    expect(scanForContacts(text)).toEqual([]);
  });
});

describe("the display object never carries a contact from the bio or profile link", () => {
  it.each([
    [{ bio: "potter | IG: @_amber" }, { instagram: "_amber" }, ["_amber"]],
    [{ bio: "potter | IG: amber.pots" }, { instagram: "amber.pots" }, ["amber.pots"]],
    [{ bio: "potter | IG: instagram.com/amber" }, { instagram: "amber" }, ["instagram.com", "/amber"]],
    [{ bio: "potter", externalUrl: "https://instagram.com/_amber/" }, { instagram: "_amber" }, ["_amber", "instagram.com"]],
    [{ bio: "potter", externalUrl: "https://example.com/shop?email=amber@example.com" }, { linkInBio: "https://example.com/shop?email=amber@example.com" }, ["example.com", "shop", "[removed]"]],
  ])("%o reveals %o and the display holds none of it", async (profile, reveal, leaks) => {
    const api = fakeAnyApi({
      "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340, "Glazing a mug, my pottery studio")], nextCursor: null }),
      "tiktok.profile": (body) => ({ handle: body.handle, followers: 812, ...profile }),
      "tiktok.profile_videos": (body) => ({ videos: [postRow("722", String(body.handle), 300, 2)] }),
    });
    const finish = toolCall("f1", "finish", { answer: "@amber glazes mugs.", creators: [{ handle: "amber", proof_video_id: "721", criteria: [{ criterion: "makes pottery", state: "supported", evidence_id: "721" }] }] });
    const model = new ScriptedModel([() => [toolCall("s1", "search_videos", { query: "pottery" }), toolCall("i1", "inspect_creator", { handle: "amber" })], () => [finish]], 0.0002, verifierSaying("supported"));
    const out = await runAgent("Find pottery creators", { kind: "free" }, services(api.make, model));
    expect(revealContact(out, "amber")).toMatchObject(reveal);
    const text = JSON.stringify(toDisplay(out));
    for (const leak of leaks) expect(text).not.toContain(leak);
    expect(scanForContacts(text)).toEqual([]);
  });
});
