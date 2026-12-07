import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { changesStill, type LiveRun } from "@/data/live";
import { liveTurns } from "@/data/liveThread";
import type { DisplayRun } from "@/server/live/displayTypes";
import { buildIcebreakers } from "@/thread/icebreakers";
import { ThreadContent } from "@/thread/ThreadContent";

// The page renders outside Next's router and Clerk here; the header (account and wallet buttons) is not under check.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => undefined }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/t/root" }));
vi.mock("@clerk/nextjs", () => ({ useAuth: () => ({ isSignedIn: true }), useClerk: () => ({ addListener: () => () => undefined }) }));
vi.mock("@/components/Header", () => ({ Header: () => null }));

/** A recorded answer whose creators carry evidence: each turn below answers with it, so unprefixed ids would be the same. */
const display = (JSON.parse(readFileSync(path.join(process.cwd(), "fixtures", "q02-claude-sub10k.json"), "utf8")) as { display: DisplayRun }).display;
const FIRST_ANSWER = display.answer[0]!.text;

const turn = (over: Partial<LiveRun>): LiveRun => ({
  id: "root",
  status: "done",
  askedAt: "2026-12-06T10:00:00.000Z",
  elapsedMs: 0,
  wallMs: 1000,
  question: null,
  error: null,
  tier: "free",
  walletStop: null,
  limitUsd: 0.1,
  progress: [],
  display,
  media: {},
  imagesPending: false,
  ...over,
});
const followUp = (over: Partial<LiveRun>) => turn({ id: "child", ...over });
const running = followUp({ status: "running", display: null, question: "Only the ones in the US", wallMs: null, elapsedMs: 4000 });

function page(root: LiveRun, isAsker: boolean, liveMs: number | null = null): string {
  const [first, ...rest] = liveTurns(root);
  return renderToStaticMarkup(
    createElement(ThreadContent, {
      thread: first!.thread,
      followUps: rest.map((t) => ({ thread: t.thread, liveElapsedMs: t.run.status === "running" ? liveMs : null })),
      isAsker,
      canFollowUp: true,
    }),
  );
}

test("each turn files its evidence under its own id, so two turns answering alike never collide", () => {
  const [first, second] = liveTurns(turn({ followUps: [followUp({})] }));
  const firstIds = Object.keys(first!.thread.evidence);
  const secondIds = Object.keys(second!.thread.evidence);
  expect(firstIds[0]).toBe("root:e0");
  expect(secondIds[0]).toBe("child:e0");
  expect(firstIds.filter((id) => secondIds.includes(id))).toEqual([]);
  // Every criterion points at evidence its own turn has.
  for (const { thread } of [first!, second!]) {
    const ids = thread.creators.flatMap((c) => c.criteria.flatMap((k) => (k.evidenceId === null ? [] : [k.evidenceId])));
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every((id) => id in thread.evidence)).toBe(true);
  }
});

test("the page keeps asking while any turn researches or saves images, and stops once all have settled", () => {
  expect(changesStill(turn({ followUps: [running] }))).toBe(true);
  expect(changesStill(turn({ followUps: [followUp({ imagesPending: true })] }))).toBe(true);
  expect(changesStill(turn({ followUps: [followUp({})] }))).toBe(false);
});

test("while a follow-up researches, the first turn's answer stays on the page above it, both answered by Potato", () => {
  const html = page(turn({ followUps: [running] }), true, 4000);
  expect(html).toContain(FIRST_ANSWER);
  expect(html).toContain("Only the ones in the US");
  expect(html).toContain("Watching reels...");
  expect(html).toContain("Researching");
  expect(html.match(/>Potato</g)).toHaveLength(2);
  // No second question while one is running.
  expect(html).not.toContain("Follow up with Potato");
});

test("the follow-up box is the asker's alone, once every turn has stopped", () => {
  const settled = turn({ followUps: [followUp({})] });
  const asker = page(settled, true);
  expect(asker).toContain("Follow up with Potato");
  expect(asker).toContain("Counts as 1 free question. This thread is public. Follow-ups here are public too.");
  expect(asker).not.toContain("Watching reels...");
  expect(page(settled, false)).not.toContain("Follow up with Potato");
});

/** A pill's label as the server markup writes it. */
const escaped = (label: string): string => label.replace(/&/g, "&amp;").replace(/'/g, "&#x27;").replace(/"/g, "&quot;");

test("the agent's own follow-up suggestions are the pills; a turn without them gets the code's", () => {
  const suggested = ["Expand to 50k followers", "Read the comments on the top post", "Check Instagram for the same hook"];
  const withThem = page(turn({ display: { ...display, followUps: suggested } }), true);
  for (const q of suggested) expect(withThem).toContain(`title="${q}"`);
  const fallback = buildIcebreakers(liveTurns(turn({}))[0]!.thread);
  expect(fallback.length).toBeGreaterThan(0);
  expect(liveTurns(turn({}))[0]!.thread.followUps).toEqual([]);
  const without = page(turn({}), true);
  for (const item of fallback) expect(without).toContain(escaped(item.label));
  for (const item of fallback) expect(withThem).not.toContain(`title="${escaped(item.prompt)}"`);
});

test("only the chosen dock ships: no design variant or dock switch is left in the source", () => {
  const root = path.join(process.cwd(), "src");
  const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && /\.tsx?$/.test(f.name));
  const names = /\b(DockA|DockB|DockC|DockD|DOCK_VARIANTS|DockVariant|DEFAULT_DOCK)\b|thread\/followup/;
  const hits = files.filter((f) => names.test(readFileSync(path.join(f.parentPath, f.name), "utf8"))).map((f) => f.name);
  expect(hits).toEqual([]);
});
