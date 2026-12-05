import { afterEach, expect, test, vi } from "vitest";
import { POST } from "@/app/api/runs/route";
import { liveThread } from "@/data/liveThread";
import { readRun } from "@/server/liveRun";
import { fakeAnyApi, services } from "../../test/fakes.ts";
import { SurplusChat } from "../../src/llm.ts";
import { fake, settled } from "./fakeServer";

afterEach(() => {
  vi.unstubAllEnvs();
});

const MODEL_KEY = "fake-model-key-for-this-check";

/** The model provider's answer when its account is out of credit, quoting the key and an owner address as an error body might. */
const OUT_OF_CREDIT = JSON.stringify({ error: { code: "insufficient_credit", message: `Account for key ${MODEL_KEY} (owner owner@example.com) has no credit left` } });

test("a run whose every model call is refused with a 402 ends as could-not-start and logs why by run id, without the key or the address", async () => {
  vi.stubEnv("SURPLUS_API_KEY", MODEL_KEY);
  fake.user = "empty_model_account";
  const refused = () => Promise.resolve(new Response(OUT_OF_CREDIT, { status: 402, headers: { "Content-Type": "application/json" } }));
  fake.services = services(fakeAnyApi({}).make, new SurplusChat(MODEL_KEY, refused));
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
  expect(mine[0]).toMatch(new RegExp(`^live run ${id} could not start: `));
  expect(mine[0]).toContain("HTTP 402 insufficient_credit");
  const all = lines.join("\n");
  expect(all).not.toContain(MODEL_KEY);
  expect(all).not.toContain("owner@example.com");
});
