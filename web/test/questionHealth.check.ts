import { sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { GET } from "@/app/api/health/questions/route";
import { db } from "@/db";
import { DAY, fakeAnyApi, NOW_SEC, proposeLimitsOn, ScriptedModel, searchRow, services, toolCall } from "../../test/fakes.ts";
import { fake } from "./fakeServer";
import { seedRun } from "./seed";

const HOUR_MS = 3_600_000;
const realFetch = globalThis.fetch;
let balanceUsd: number;
let questions: number;

/** An app that answers the test question: each network's search gives one video, and the model lists its creator. */
function working() {
  const reel = { shortcode: "DXHRGxvzdVo", username: "naoki", caption: "pottery", views: 5000, createdUtc: NOW_SEC - 2 * DAY };
  const api = fakeAnyApi({ "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340)] }), "instagram.reels_search": () => ({ reels: [reel] }) });
  const search = (platform: string) => toolCall(platform, "search_videos", { platform, query: "pottery" });
  const script = [
    () => {
      questions += 1;
      return [search("tiktok"), search("instagram")];
    },
    () => [toolCall("f", "finish", { answer: "@amber makes pottery.", creators: [{ handle: "amber", proof_video_id: "721", criteria: [] }] })],
  ];
  return services(api.make, new ScriptedModel(script, undefined, undefined, undefined, proposeLimitsOn(["tiktok", "instagram"])));
}

const visit = async () => {
  const res = await GET();
  return { status: res.status, ...((await res.json()) as { ok: boolean; problem: string | null; testedAt: string | null }) };
};

const known = globalThis as { __creatorQuestionHealth?: { testedAt: number | null } };
const testedAt = () => known.__creatorQuestionHealth?.testedAt ?? null;

/** A visit that starts the test question, then the visit after it has ended: what the monitor is told. */
async function visitAfterTest() {
  const before = testedAt();
  await visit();
  while (testedAt() === before) await new Promise<void>((resolve) => setImmediate(resolve));
  return visit();
}

beforeEach(async () => {
  delete known.__creatorQuestionHealth;
  await db().execute(sql`truncate runs`);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  balanceUsd = 5;
  questions = 0;
  fake.services = working();
  globalThis.fetch = async (input) => {
    if (!String(input).endsWith("/v1/balance")) throw new Error("No network in checks");
    return Response.json({ usd: balanceUsd });
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  globalThis.fetch = realFetch;
});

test("the app asks itself a question, says it was answered, and does not ask again for six hours", async () => {
  expect(await visitAfterTest()).toMatchObject({ status: 200, ok: true, problem: null });
  vi.setSystemTime(Date.now() + 5 * HOUR_MS);
  await visit();
  expect(questions).toBe(1);
  fake.services = working();
  vi.setSystemTime(Date.now() + 2 * HOUR_MS);
  expect(await visitAfterTest()).toMatchObject({ status: 200 });
  expect(questions).toBe(2);
});

// The outage of 2026-12-08 to 22: starting a run threw, and /api/health went on answering 200.
test("a question that cannot start is a problem at the next visit, asked again an hour later, and cleared once it works", async () => {
  fake.services = null;
  expect(await visitAfterTest()).toMatchObject({ status: 503, ok: false, problem: "the test question could not run" });
  fake.services = working();
  vi.setSystemTime(Date.now() + HOUR_MS);
  expect(await visitAfterTest()).toMatchObject({ status: 200, problem: null });
});

test("an answer without a creator, or without one network's videos, is a problem", async () => {
  fake.services = services(fakeAnyApi({}).make, new ScriptedModel([() => [toolCall("f", "finish", { answer: "None." })]]));
  expect(await visitAfterTest()).toMatchObject({ status: 503, problem: "the test question got no videos from tiktok or instagram" });
});

test("a nearly empty balance is a problem before it stops questions", async () => {
  balanceUsd = 0.4;
  expect(await visitAfterTest()).toMatchObject({ status: 503, problem: "the AnyAPI balance that pays for free questions is nearly empty" });
  expect(questions).toBe(0);
});

test("three real questions that all failed are a problem at once, whatever the last test said; one that was answered is not", async () => {
  expect(await visitAfterTest()).toMatchObject({ status: 200 });
  for (const n of [1, 2, 3]) await seedRun({ id: `aabbccdd000${n}`, status: "failed" });
  expect(await visit()).toMatchObject({ status: 503, problem: "every question of the last two hours failed" });
  await seedRun({ id: "aabbccdd0004", status: "done" });
  expect(await visit()).toMatchObject({ status: 200 });
});
