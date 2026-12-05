import { expect, test, vi } from "vitest";
import { POST } from "@/app/api/runs/route";
import { readRun } from "@/server/liveRun";
import { fakeAnyApi, services } from "../../test/fakes.ts";
import { fake, settled } from "./fakeServer";

test("a run that throws leaves its error in the server log by run id, with no contact detail, and the visitor sees only the plain failure", async () => {
  fake.user = "throwing_account";
  const base = services(fakeAnyApi({}).make, { complete: () => Promise.reject(new Error("unused")) });
  fake.services = {
    ...base,
    anyapi: () => {
      throw new Error("the data client could not open for creator@example.com");
    },
  };
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    const started = await POST(new Request("http://check.invalid/api/runs", { method: "POST", body: JSON.stringify({ question: "Find pottery creators" }) }));
    const { id } = (await started.json()) as { id: string };
    await settled(id);

    const lines = logged.mock.calls.map((args) => String(args[0]));
    const line = lines.find((l) => l.startsWith(`live run ${id} failed: `));
    expect(line).toContain("Error: the data client could not open for [removed]");
    expect(line).toMatch(/\n\s+at /);
    expect(lines.join("\n")).not.toContain("creator@example.com");
    const run = await readRun(id, fake.user);
    expect(run?.status).toBe("failed");
    expect(run?.error).toBe("Something went wrong on our side.");
  } finally {
    logged.mockRestore();
  }
});
