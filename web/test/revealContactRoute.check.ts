import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST } from "@/app/api/reveal/route";
import { getThread } from "@/data/fixtures";
import { db } from "@/db";
import { placeholderEmail } from "@/lib/placeholderEmail";
import { fake } from "./fakeServer";
import { seedRun } from "./seed";

const id = "aabbccdd0202";
const handle = "maker_two";
const record = {
  contacts: {
    [handle]: [
      { source: "profile_link", kind: "link", value: "https://example.com/maker-shop" },
      { source: "bio", kind: "messenger", value: "IG: @Maker.Two" },
      { source: "caption", kind: "email", value: "caption@example.com" },
    ],
  },
};
const seed = (creator: Record<string, unknown>, contacts: unknown = record) =>
  seedRun({ id, status: "done", display: { question: "Find creators", sections: [], creators: [{ handle, ...creator }], videos: [] }, record: contacts });
const reveal = () => POST(new Request("http://check.invalid/api/reveal", { method: "POST", body: JSON.stringify({ threadId: id, handle, tier: "wallet" }) }));

beforeEach(async () => {
  vi.stubEnv("NODE_ENV", "development");
  fake.user = "maker_viewer";
  await db().execute(sql`truncate runs`);
});
afterEach(() => vi.unstubAllEnvs());

test("a creator with no bio email still reveals the profile link and the linked Instagram handle, never a caption's email", async () => {
  await seed({ hasPublicEmail: false, hasPublicContact: true });
  const body = await (await reveal()).text();
  expect(JSON.parse(body)).toEqual({ kind: "revealed", email: null, linkInBio: "https://example.com/maker-shop", instagram: "maker.two", placeholder: false });
  expect(body).not.toContain("caption@example.com");
});

test("a run saved before contact details beyond the email reads only whether there is an email", async () => {
  await seed({ hasPublicEmail: false });
  expect(await (await reveal()).json()).toEqual({ kind: "none" });
});

test("a creator whose record holds no profile contact reveals none", async () => {
  await seed({ hasPublicEmail: false, hasPublicContact: true }, { contacts: { [handle]: [{ source: "caption", kind: "link", value: "https://example.com/x" }] } });
  expect(await (await reveal()).json()).toEqual({ kind: "none" });
});

test("a recorded answer reveals a made-up example.com address, and no link or Instagram handle, for a creator whose bio had an email", async () => {
  const thread = getThread("claude-sub10k");
  const withEmail = thread?.creators.find((c) => c.hasPublicEmail);
  if (!withEmail) throw new Error("the recorded answer has no creator with a public email");
  const res = await POST(new Request("http://check.invalid/api/reveal", { method: "POST", body: JSON.stringify({ threadId: "claude-sub10k", handle: withEmail.handle, tier: "wallet" }) }));
  expect(await res.json()).toEqual({ kind: "revealed", email: placeholderEmail(withEmail.handle), linkInBio: null, instagram: null, placeholder: true });
});

// Phase 3 of TikTok + Instagram Reels (2026-12-06): one handle on both networks is two creators, so Reveal asks by network.
test("the same handle on TikTok and Instagram reveals each network's own contacts, and only for a creator shown on it", async () => {
  const both = {
    contacts: {
      [handle]: [{ source: "profile_link", kind: "link", value: "https://example.com/tiktok-shop" }],
      [`instagram:${handle}`]: [{ source: "profile_link", kind: "link", value: "https://example.com/reels-shop" }],
    },
  };
  const shown = (platform: string) => ({ handle, platform, hasPublicEmail: false, hasPublicContact: true });
  const ask = (platform?: string) =>
    POST(new Request("http://check.invalid/api/reveal", { method: "POST", body: JSON.stringify({ threadId: id, handle, platform, tier: "wallet" }) }));
  await seedRun({ id, status: "done", display: { question: "Find creators", sections: [], creators: [shown("tiktok"), shown("instagram")], videos: [] }, record: both });
  expect(await (await ask("instagram")).json()).toMatchObject({ kind: "revealed", linkInBio: "https://example.com/reels-shop", instagram: null });
  expect(await (await ask("tiktok")).json()).toMatchObject({ kind: "revealed", linkInBio: "https://example.com/tiktok-shop" });
  // A page loaded before Instagram sends no network: TikTok.
  expect(await (await ask()).json()).toMatchObject({ kind: "revealed", linkInBio: "https://example.com/tiktok-shop" });
  expect((await ask("youtube")).status).toBe(400);

  await db().execute(sql`truncate runs`);
  await seedRun({ id, status: "done", display: { question: "Find creators", sections: [], creators: [shown("tiktok")], videos: [] }, record: both });
  expect(await (await ask("instagram")).json()).toEqual({ kind: "none" });
});
