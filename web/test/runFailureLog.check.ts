import { afterEach, expect, test, vi } from "vitest";
import { POST } from "@/app/api/runs/route";
import { readRun } from "@/server/liveRun";
import { fakeAnyApi, services } from "../../test/fakes.ts";
import { fake, settled } from "./fakeServer";

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Starts a run whose data client throws `err`, waits for it to end, and returns its id and every server log line. */
async function failingRun(err: Error): Promise<{ id: string; lines: string[] }> {
  fake.user = "throwing_account";
  const base = services(fakeAnyApi({}).make, { complete: () => Promise.reject(new Error("unused")) });
  fake.services = {
    ...base,
    anyapi: () => {
      throw err;
    },
  };
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    const started = await POST(new Request("http://check.invalid/api/runs", { method: "POST", body: JSON.stringify({ question: "Find pottery creators" }) }));
    const { id } = (await started.json()) as { id: string };
    await settled(id);
    return { id, lines: logged.mock.calls.map((args) => String(args[0])) };
  } finally {
    logged.mockRestore();
  }
}

test("a run that throws leaves its error in the server log by run id, with no contact detail, and the visitor sees only the plain failure", async () => {
  const { id, lines } = await failingRun(new Error("the data client could not open for creator@example.com"));
  const line = lines.find((l) => l.startsWith(`live run ${id} failed: `));
  expect(line).toContain("Error: the data client could not open for [removed]");
  expect(line).toMatch(/\n\s+at /);
  expect(lines.join("\n")).not.toContain("creator@example.com");
  const run = await readRun(id, fake.user);
  expect(run?.status).toBe("failed");
  expect(run?.error).toBe("Something went wrong on our side.");
});

test("a run whose error quotes a configured secret logs the line without it, and an empty setting removes nothing", async () => {
  const houseKey = "fake-house-key-for-this-check\nsecond-line";
  const modelKey = "fake-model-key-for-this-check";
  vi.stubEnv("ANYAPI_HOUSE_API_KEY", houseKey);
  vi.stubEnv("SURPLUS_API_KEY", modelKey);
  vi.stubEnv("CLERK_SECRET_KEY", "");
  const { id, lines } = await failingRun(new TypeError(`"Bearer ${houseKey}" is an invalid header value, and ${modelKey} too`));
  const line = lines.find((l) => l.startsWith(`live run ${id} failed: `));
  expect(line).toContain('TypeError: "Bearer [secret removed]" is an invalid header value, and [secret removed] too');
  expect(line).toMatch(/\n\s+at /);
  const all = lines.join("\n");
  expect(all).not.toContain("fake-house-key-for-this-check");
  expect(all).not.toContain("second-line");
  expect(all).not.toContain(modelKey);
});

test("an error that quotes an encoded answer logs neither the phone number, the address nor the configured key", async () => {
  const modelKey = "fake-model-key-for-review";
  vi.stubEnv("SURPLUS_API_KEY", modelKey);
  const escaped = JSON.stringify({ error: { message: "Account contact:\n2125550199\nowner@example.com" } });
  const entities = `Key ${modelKey.replaceAll("-", "&#45;")} (owner&#64;example.com)`;
  for (const message of [escaped, entities]) {
    const { id, lines } = await failingRun(new SyntaxError(message));
    const line = lines.find((l) => l.startsWith(`live run ${id} failed: `));
    expect(line).toMatch(/^live run \S+ failed: an error whose text is withheld: it holds encoded characters\n\s+at /);
    for (const piece of ["2125550199", "owner@example.com", "owner&#64;", modelKey, "review"]) expect(lines.join("\n")).not.toContain(piece);
  }
});
