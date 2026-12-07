import { describe, expect, it } from "vitest";
import { MemoryContactStore } from "../src/contactStore.ts";
import { MemoryEvidenceStore } from "../src/evidence.ts";
import type { Check } from "../src/finish/checks.ts";
import { admitClose } from "../src/finish/close.ts";
import { toCreatorRow, toVideoRow } from "../src/ingest.ts";
import type { ToolContext } from "../src/tools/context.ts";
import { CLOSE_HINT, inspectCreator } from "../src/tools/inspectCreator.ts";
import { DAY, kept, NOW_SEC, searchRow } from "./fakes.ts";

const q = (kind: Check["kind"], value: number | string): Check => ({ kind, value, from: "question" });

/** One creator, @ann, with one proof video and a profile; `video` and `followers` override what the check reads. */
function store(video: Record<string, unknown>, followers: number) {
  const s = new MemoryEvidenceStore();
  const contacts = new MemoryContactStore();
  const v = toVideoRow({ ...searchRow("1", "ann", 250_000, "my AI study app"), createdUtc: NOW_SEC - DAY, region: "US", ...video }, "study app", contacts);
  if (v) s.putVideo(v);
  s.putCreator(kept(toCreatorRow({ handle: "ann", followers, bio: "student" }, "ann", contacts, [])));
  return s;
}

const nominate = (s: MemoryEvidenceStore, check: Check) => admitClose({ store: s, checks: [check], nowSec: NOW_SEC, exact: new Set() }, [{ handle: "ann", platform: "tiktok", proof_video_id: "1", evidence_id: null }]);

describe("the close bound: at most twice an upper limit, at least half a lower limit", () => {
  it.each([
    ["followers_at_most 10,000: 20,000 followers", q("followers_at_most", 10_000), {}, 20_000, true],
    ["followers_at_most 10,000: 20,001 followers", q("followers_at_most", 10_000), {}, 20_001, false],
    ["proof_posted_within_days 30: posted 60 days ago", q("proof_posted_within_days", 30), { createdUtc: NOW_SEC - 60 * DAY }, 1_000, true],
    ["proof_posted_within_days 30: posted 61 days ago", q("proof_posted_within_days", 30), { createdUtc: NOW_SEC - 61 * DAY }, 1_000, false],
    ["followers_at_least 10,000: 5,000 followers", q("followers_at_least", 10_000), {}, 5_000, true],
    ["followers_at_least 10,000: 4,999 followers", q("followers_at_least", 10_000), {}, 4_999, false],
    ["proof_views_at_least 100,000: 50,000 views", q("proof_views_at_least", 100_000), { views: 50_000 }, 1_000, true],
    ["proof_views_at_least 100,000: 49,999 views", q("proof_views_at_least", 100_000), { views: 49_999 }, 1_000, false],
  ] as const)("%s", (_name, check, video, followers, admitted) => {
    const { close, notes } = nominate(store(video, followers), check);
    expect(close.map((c) => c.handle)).toEqual(admitted ? ["ann"] : []);
    if (!admitted) expect(notes[0]?.reason).toMatch(/^not shown as close: too far outside the limit: /);
  });

  it("still admits a region miss, which has no distance", () => {
    const { close } = nominate(store({ region: "CA" }, 1_000), q("proof_region", "US"));
    expect(close.map((c) => c.missed)).toEqual(["proof video posted from Canada, asked for the United States"]);
  });
});

/** The inspect_creator result for @ann, whose profile this run already read, under the question's checks. */
async function inspected(followers: number | null, checks: Check[]) {
  const s = new MemoryEvidenceStore();
  s.putCreator(kept(toCreatorRow({ handle: "ann", followers, bio: "student" }, "ann", new MemoryContactStore(), [])));
  const ctx = { store: s, contacts: new MemoryContactStore(), nowSec: NOW_SEC, questionChecks: checks, lookedFor: new Set(), touchedCreators: new Set(), profileAttempts: new Map(), allowedPlatforms: new Set(["tiktok"]) } as unknown as ToolContext;
  return inspectCreator(ctx, { handle: "ann" });
}

describe("inspect_creator's close hint, only within the close bound", () => {
  it.each([
    [20_000, [q("followers_at_most", 10_000)], true],
    [20_001, [q("followers_at_most", 10_000)], false],
    [5_000, [q("followers_at_least", 10_000)], true],
    [4_999, [q("followers_at_least", 10_000)], false],
  ] as const)("%d followers against %o: hint %s", async (followers, checks, hinted) => {
    const out = await inspected(followers, [...checks]);
    expect(out.ruled_out).toBeDefined();
    expect(out.close_match).toBe(hinted ? CLOSE_HINT : undefined);
  });
});
