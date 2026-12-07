import { and, eq, isNull, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { POST as followUp } from "@/app/api/runs/[id]/follow-up/route";
import { DELETE as remove } from "@/app/api/runs/[id]/route";
import { POST as ask } from "@/app/api/runs/route";
import { questionAllowance } from "@/auth/questionQuota";
import { db } from "@/db";
import { questionClaims, runMedia, runs } from "@/db/schema";
import { admitRun } from "@/server/live/admit";
import { saveMedia } from "@/server/live/media";
import { askedRuns, finishedRuns, markRemoved, newRunId, type RunMeta } from "@/server/live/store";
import { readMedia, readRedirectRoot, readRun, revealBioContact } from "@/server/liveRun";
import { fakeAnyApi, ScriptedModel, services, toolCall } from "../../test/fakes.ts";
import type { DisplayRun } from "@/server/live/displayTypes";
import { fake, settled } from "./fakeServer";
import { DEAD_OWNER, seedRun } from "./seed";

// The follow-up plan's Phase 2 (2026-12-06): a thread's asker asks again in the same thread, and every turn is one thread.

const ROOT = "aaaaaaaa0001";
const CHILD = "aaaaaaaa0002";
const ASKER = "thread_asker";
const RESTARTED = "The server restarted while this question was being researched.";
const host = "https://p16-sign.tiktokcdn-us.com";

const started: string[] = [];
const turnFinishing = () => new ScriptedModel([() => [toolCall("s", "search_videos", { query: "pottery" })], () => [toolCall("f", "finish", { answer: "No creators found." })]]);
const body = (question: string) => ({ method: "POST", body: JSON.stringify({ question }) });
async function askRoot(): Promise<string> {
  const res = await ask(new Request("http://check.invalid/api/runs", body("Find pottery creators")));
  const { id } = (await res.json()) as { id: string };
  await settled(id);
  return id;
}
async function askFollowUp(rootId: string, question = "Find 5 more like those"): Promise<Response> {
  const res = await followUp(new Request(`http://check.invalid/api/runs/${rootId}/follow-up`, body(question)), { params: Promise.resolve({ id: rootId }) });
  if (res.status === 200) started.push(((await res.clone().json()) as { id: string }).id);
  return res;
}
const row = async (id: string) => (await db().select().from(runs).where(eq(runs.id, id)))[0];
const claimOf = async (id: string) => (await db().select().from(questionClaims).where(eq(questionClaims.runId, id))).length;
const meta = (): RunMeta => ({ id: newRunId(), question: "Find more", startedAt: new Date().toISOString(), status: "running", error: null, finishedAt: null });

const creator = (handle: string, contact = true, video = "111") => ({
  handle,
  platform: "tiktok",
  avatarUrl: `${host}/${handle}.jpeg`,
  followers: 1000,
  usualViews: 500,
  hasPublicContact: contact,
  proofVideo: { id: video, imageUrl: `${host}/${video}.jpeg`, views: 900 },
});
const display = (creators: unknown[], videos: unknown[] = []) => ({ question: "Find creators", answer: [], sections: [], creators, videos, patterns: [] });

beforeEach(async () => {
  await db().execute(sql`truncate runs, question_claims, house_spend, run_media`);
  fake.user = ASKER;
  fake.services = services(fakeAnyApi({}).make, turnFinishing());
});
afterEach(async () => {
  for (const id of started.splice(0)) await settled(id);
});

describe("who may follow up", () => {
  test("the asker follows up in the thread with the thread's earlier turn as context; the follow-up reads back as the thread's next turn", async () => {
    const rootId = await askRoot();
    const model = turnFinishing();
    fake.services = services(fakeAnyApi({}).make, model);
    const res = await askFollowUp(rootId);
    expect(res.status).toBe(200);
    const { id, rootId: thread } = (await res.json()) as { id: string; rootId: string };
    expect(thread).toBe(rootId);
    await settled(id);
    expect(JSON.stringify(model.requests[0]?.messages)).toContain("Find pottery creators");
    const read = await readRun(rootId, null);
    expect(read?.followUps?.map((t) => [t.id, t.status])).toEqual([[id, "done"]]);
    expect(await readRun(id, ASKER)).toBeNull();
    expect(await readRedirectRoot(id, null)).toBe(rootId);
    expect(await readRedirectRoot(rootId, null)).toBeNull();
  });

  test("another account is refused with 403, a signed-out visitor with 401, and an unknown, removed or follow-up id with 404", async () => {
    await seedRun({ id: ROOT, status: "done", askerId: ASKER });
    await seedRun({ id: CHILD, status: "done", askerId: ASKER, parentId: ROOT });
    fake.user = "someone_else";
    expect((await askFollowUp(ROOT)).status).toBe(403);
    fake.user = null;
    expect((await askFollowUp(ROOT)).status).toBe(401);
    fake.user = ASKER;
    expect((await askFollowUp("bbbbbbbb0001")).status).toBe(404);
    expect((await askFollowUp(CHILD)).status).toBe(404);
    await markRemoved(ROOT, ASKER);
    expect((await askFollowUp(ROOT)).status).toBe(404);
    expect(await db().select().from(questionClaims)).toEqual([]);
  });
});

describe("one turn at a time, and a restart never holds a thread", () => {
  test("a turn still running blocks a second follow-up with 409", async () => {
    await seedRun({ id: ROOT, status: "done", askerId: ASKER });
    await seedRun({ id: CHILD, status: "running", askerId: ASKER, parentId: ROOT });
    const res = await askFollowUp(ROOT);
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: string }).error).toBe("Wait for the current question to finish before asking a follow-up.");
  });

  test("a follow-up whose process died is ended as restarted and given back, its first question left done, and a new follow-up starts", async () => {
    const rootId = await askRoot();
    await seedRun({ id: CHILD, status: "running", askerId: ASKER, parentId: rootId, owner: DEAD_OWNER });
    await db().insert(questionClaims).values({ runId: CHILD, accountId: ASKER, at: new Date() });
    const res = await askFollowUp(rootId);
    expect(res.status).toBe(200);
    expect(await row(CHILD)).toMatchObject({ status: "failed", error: RESTARTED });
    expect(await claimOf(CHILD)).toBe(0);
    expect((await row(rootId))?.status).toBe("done");
  });

  test("reading the thread ends a follow-up whose process died, too", async () => {
    await seedRun({ id: ROOT, status: "done", askerId: ASKER });
    await seedRun({ id: CHILD, status: "running", askerId: ASKER, parentId: ROOT, owner: DEAD_OWNER });
    await db().insert(questionClaims).values({ runId: CHILD, accountId: ASKER, at: new Date() });
    const read = await readRun(ROOT, ASKER);
    expect(read?.followUps?.[0]).toMatchObject({ id: CHILD, status: "failed", error: RESTARTED });
    expect(await claimOf(CHILD)).toBe(0);
  });
});

describe("what a follow-up counts and who pays", () => {
  test("a free follow-up counts one question: after a thread's first question and one follow-up, a third is refused", async () => {
    const rootId = await askRoot();
    const res = await askFollowUp(rootId);
    const { id } = (await res.json()) as { id: string };
    await settled(id);
    expect(await claimOf(id)).toBe(1);
    expect((await questionAllowance(ASKER))?.left).toBe(0);
    expect((await askFollowUp(rootId)).status).toBe(429);
  });

  test("a private wallet thread refuses a follow-up asked off the wallet, which would be public", async () => {
    await seedRun({ id: ROOT, status: "done", askerId: ASKER, tier: "wallet" });
    expect(await admitRun(meta(), ASKER, "free", ROOT)).toEqual({ refused: "wallet-required" });
    expect((await askFollowUp(ROOT)).status).toBe(409);
    expect(await admitRun(meta(), "someone_else", "wallet", ROOT)).toEqual({ refused: "missing" });
  });
});

describe("who sees a thread's turns and images", () => {
  const avatar = { type: "image/jpeg", bytes: Buffer.from("saved") };

  test("a public thread's wallet follow-up and its images are public; a wallet thread's are its asker's only", async () => {
    await seedRun({ id: ROOT, status: "done", askerId: ASKER, display: display([creator("potter")]) });
    await seedRun({ id: CHILD, status: "done", askerId: ASKER, parentId: ROOT, tier: "wallet", display: display([creator("glazer", true, "222")]) });
    await db().insert(runMedia).values({ runId: CHILD, file: "avatar-glazer.jpg", ...avatar });
    expect((await readRun(ROOT, null))?.followUps?.map((t) => t.id)).toEqual([CHILD]);
    expect(await readMedia(CHILD, "avatar-glazer.jpg", null)).not.toBeNull();

    await db().update(runs).set({ tier: "wallet" }).where(eq(runs.id, ROOT));
    expect(await readRun(ROOT, null)).toBeNull();
    expect(await readMedia(CHILD, "avatar-glazer.jpg", null)).toBeNull();
    expect(await readMedia(CHILD, "avatar-glazer.jpg", ASKER)).not.toBeNull();
    expect(await readRedirectRoot(CHILD, null)).toBeNull();
  });

  test("a follow-up saves only images no turn of its thread saved, on its first save and on a resumed one, and shows the earlier turn's", async () => {
    await seedRun({ id: ROOT, status: "done", askerId: ASKER, display: display([creator("potter")]) });
    await db().insert(runMedia).values({ runId: ROOT, file: "avatar-potter.jpg", ...avatar });
    const turn2 = display([creator("potter")], [{ id: "333", imageUrl: `${host}/333.jpeg` }]) as unknown as DisplayRun;
    const fetched: string[] = [];
    const network = globalThis.fetch;
    globalThis.fetch = async (input) => {
      fetched.push(String(input));
      return new Response("jpeg", { headers: { "content-type": "image/jpeg" } });
    };
    try {
      await seedRun({ id: CHILD, status: "done", askerId: ASKER, parentId: ROOT, display: turn2 });
      await saveMedia(CHILD, turn2);
      expect(fetched.sort()).toEqual([`${host}/111.jpeg`, `${host}/333.jpeg`]);

      // A dead process left the second turn's save part-way: the read resumes it, and still skips what the thread has.
      const third = "aaaaaaaa0003";
      fetched.length = 0;
      await db().delete(runMedia).where(eq(runMedia.file, "video-333.jpg"));
      await seedRun({ id: third, status: "done", askerId: ASKER, parentId: ROOT, owner: DEAD_OWNER, display: turn2 });
      await readRun(ROOT, null);
      while ((await row(third))?.mediaSavedAt === null) await new Promise<void>((resolve) => setImmediate(resolve));
      expect(fetched).toEqual([`${host}/333.jpeg`]);
    } finally {
      globalThis.fetch = network;
    }
    const read = await readRun(ROOT, null);
    expect(read?.followUps?.[0]?.media["avatar-potter"]).toBe(`/api/media/${ROOT}/avatar-potter.jpg`);
  });
});

describe("removing a thread", () => {
  test("removing the first question removes every follow-up; a follow-up's id is not removed alone; lists show first questions only", async () => {
    await seedRun({ id: ROOT, status: "done", askerId: ASKER });
    await seedRun({ id: CHILD, status: "done", askerId: ASKER, parentId: ROOT });
    expect((await finishedRuns()).map((r) => r.id)).toEqual([ROOT]);
    expect((await askedRuns(ASKER, 6)).runs.map((r) => r.id)).toEqual([ROOT]);
    const del = (id: string) => remove(new Request("http://check.invalid", { method: "DELETE" }), { params: Promise.resolve({ id }) });
    expect((await del(CHILD)).status).toBe(404);
    expect((await row(CHILD))?.removedAt).toBeNull();
    expect((await del(ROOT)).status).toBe(204);
    expect(await db().select().from(runs).where(isNull(runs.removedAt))).toEqual([]);
  });

  test("a follow-up admitted while its thread is removed never outlives it", async () => {
    await seedRun({ id: ROOT, status: "done", askerId: ASKER });
    const [admitted] = await Promise.all([admitRun(meta(), ASKER, "wallet", ROOT), markRemoved(ROOT, ASKER)]);
    expect([{ admitted: true }, { refused: "missing" }]).toContainEqual(admitted);
    expect(await db().select().from(runs).where(and(isNull(runs.removedAt), eq(runs.parentId, ROOT)))).toEqual([]);
  });
});

describe("Reveal across a thread's turns", () => {
  const contact = (value: string) => [{ source: "bio", kind: "email", value }];
  beforeEach(async () => {
    await seedRun({ id: ROOT, status: "done", askerId: ASKER, display: display([creator("potter")]), record: { contacts: { potter: contact("old@example.com") } } });
    const latest = { potter: contact("new@example.com"), glazer: contact("glazer@example.com"), unseen: contact("unseen@example.com") };
    await seedRun({ id: CHILD, status: "done", askerId: ASKER, parentId: ROOT, display: display([creator("glazer", true, "222")]), record: { contacts: latest } });
  });

  test("reveals a creator the follow-up showed, never one it researched without showing, and the newest turn's contact first", async () => {
    expect(await revealBioContact(ROOT, "glazer", ASKER)).toMatchObject({ email: "glazer@example.com" });
    expect(await revealBioContact(ROOT, "unseen", ASKER)).toBeNull();
    expect(await revealBioContact(ROOT, "potter", ASKER)).toMatchObject({ email: "new@example.com" });
    expect(await revealBioContact(CHILD, "glazer", ASKER)).toBeUndefined();
  });
});
