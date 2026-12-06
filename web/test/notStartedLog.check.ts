import { afterEach, expect, test, vi } from "vitest";
import { POST } from "@/app/api/runs/route";
import { liveThread } from "@/data/liveThread";
import { readRun } from "@/server/liveRun";
import { fakeAnyApi, services } from "../../test/fakes.ts";
import type { FetchFn } from "../../src/anyapi.ts";
import { SurplusChat } from "../../src/llm.ts";
import { fake, settled } from "./fakeServer";

afterEach(() => {
  vi.unstubAllEnvs();
});

const MODEL_KEY = "fake-model-key-for-review";

/** A model service that answers every call with `status` and `body`. */
function answering(status: number, body: string): FetchFn {
  return () => Promise.resolve(new Response(body, { status, headers: { "Content-Type": "application/json" } }));
}

/** Starts a run whose model calls all go to `fetchFn`, checks it ends as could-not-start, and returns its one log line. */
async function notStartedLine(fetchFn: FetchFn): Promise<string> {
  vi.stubEnv("SURPLUS_API_KEY", MODEL_KEY);
  fake.user = "empty_model_account";
  fake.services = services(fakeAnyApi({}).make, new SurplusChat(MODEL_KEY, fetchFn));
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  let id: string;
  let lines: string[];
  try {
    const started = await POST(new Request("http://check.invalid/api/runs", { method: "POST", body: JSON.stringify({ question: "Find pottery creators" }) }));
    ({ id } = (await started.json()) as { id: string });
    await settled(id);
    lines = logged.mock.calls.map((args) => String(args[0]));
  } finally {
    logged.mockRestore();
  }

  const run = await readRun(id, fake.user);
  expect(run?.status).toBe("failed");
  expect(run?.error).toBe("The research could not start.");
  expect(liveThread(run!).answer.map((s) => s.text)).toEqual(["The research could not start. Nothing was spent."]);
  const mine = lines.filter((l) => l.includes(id));
  expect(mine).toHaveLength(1);
  const prefix = `live run ${id} could not start: `;
  expect(mine[0]!.startsWith(prefix)).toBe(true);
  return mine[0]!.slice(prefix.length);
}

/** Each model call the line names, split into its model and what it says about that call. */
function calls(line: string): { model: string; why: string }[] {
  return line.split("; ").map((part) => {
    const [model, why] = part.split(": ");
    return { model: model!, why: why! };
  });
}

/** The line holds nothing of the body: no part of the phone number, of the address or of the key, in any encoding. */
function expectNoOutsideText(line: string): void {
  for (const piece of ["555", "0199", "owner", "example", "review", "Account", "credit left"]) expect(line).not.toContain(piece);
}

test("a body whose escaped newline hides a phone number and an address from the scrub logs only each model, HTTP 402 and the code", async () => {
  const body = JSON.stringify({ error: { code: "insufficient_credit", message: "Account contact:\n2125550199\nowner@example.com" } });
  const line = await notStartedLine(answering(402, body));
  for (const call of calls(line)) {
    expect(call.model).toMatch(/^[\w./-]+$/);
    expect(call.why).toBe("HTTP 402 insufficient_credit");
  }
  expectNoOutsideText(line);
});

test("a body holding the configured key as HTML entities logs only each model, HTTP 402 and the code", async () => {
  const encodedKey = MODEL_KEY.replaceAll("-", "&#45;");
  const body = JSON.stringify({ error: { code: "insufficient_credit", message: `Key ${encodedKey} (owner&#64;example.com) has no credit left` } });
  const line = await notStartedLine(answering(402, body));
  for (const call of calls(line)) expect(call.why).toBe("HTTP 402 insufficient_credit");
  expectNoOutsideText(line);
});

test("an error code that is not only ASCII letters, digits, _, - and . is left out, and the line still names the status", async () => {
  const body = JSON.stringify({ error: { code: "insufficient credit: owner@example.com", message: "Account has no credit left" } });
  const line = await notStartedLine(answering(402, body));
  for (const call of calls(line)) expect(call.why).toBe("HTTP 402");
  expectNoOutsideText(line);
});
