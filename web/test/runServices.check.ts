import { afterEach, expect, test, vi } from "vitest";
import { AGENT_MODELS, CONTACT_SCAN_MODEL, VERIFIER_MODEL, VIDEO_MODELS } from "../../src/index.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

// No question ran from 2026-12-08 to 22: each start looked its sources up in AnyAPI's catalog by an id AnyAPI had renamed.
test("a question starts on the model list alone, whatever AnyAPI's catalog says", async () => {
  const models = [...AGENT_MODELS, VIDEO_MODELS.primary, VIDEO_MODELS.fallback, VERIFIER_MODEL, CONTACT_SCAN_MODEL];
  const asked: string[] = [];
  globalThis.fetch = async (input) => {
    asked.push(new URL(String(input)).pathname);
    return Response.json({ lanes: [], data: models.map((id) => ({ id, pricing: { prompt: "0", completion: "0" } })) });
  };
  // test/setup.ts replaces runServices for every other check.
  const { runServices } = await vi.importActual<typeof import("@/server/live/services")>("@/server/live/services");
  expect(Object.keys((await runServices()).modelPrices).sort()).toEqual([...new Set(models)].sort());
  expect(asked).toHaveLength(1);
  expect(asked[0]).toMatch(/\/models$/);
});
