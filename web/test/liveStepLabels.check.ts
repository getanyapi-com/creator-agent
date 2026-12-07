import { expect, test } from "vitest";
import { liveProgress } from "@/server/live/liveSteps";
import type { DisplayStep } from "@/server/live/displayTypes";
import { gateStep, intakeStep, toolStep, turnStep, unconfirmedStep, verifyStep } from "../../src/display/steps.ts";
import type { TraceToolCall } from "../../src/trace.ts";

const call = { startedMs: 0, ms: 1, costUsd: 0, ok: true };
const tool = (name: string, args: object, result: Record<string, unknown>): TraceToolCall => ({ name, args: JSON.stringify(args), result, startedMs: 0, ms: 1, costUsd: 0, fetched: [] });
const keep = (q: string) => q;
const author = () => "potter";

/** What the browser shows for a step the core built. */
const shown = (s: DisplayStep): string => liveProgress([{ step: s, spentUsd: 0, limitUsd: 0.1, elapsedMs: 0 }])[0]!.step.label;

// The first user test (2026-11-22): six seconds in, the reading of the question's limits showed as "Checked the answer",
// and every answer step as "Wrote the answer", sent back or not.
test("each step the core builds gets a live label that is true of it, with no search words", () => {
  const cases: [DisplayStep, string][] = [
    [intakeStep({ status: "read", checks: [], wanted: null, rejected: [], call, platforms: ["tiktok"] }), "Read the limits the question states"],
    [intakeStep({ status: "failed", checks: [], wanted: null, rejected: [], call: { ...call, ok: false }, platforms: ["tiktok"] }), "Could not read the question's limits"],
    [turnStep({ turn: 1, model: "m", startedMs: 0, ms: 1, costUsd: 0, finishReason: null, attempts: [], content: "", toolCalls: [], note: null }), "Planned the next steps"],
    [turnStep({ turn: 1, model: null, startedMs: 0, ms: 1, costUsd: 0, finishReason: null, attempts: [], content: "", toolCalls: [], note: null }), "The model did not answer"],
    [toolStep(tool("search_videos", { query: "pottery wheel" }, { new_videos: 3 }), keep, author), "Searched TikTok"],
    [toolStep(tool("inspect_creator", { handle: "potter" }, { followers: 10 }), keep, author), "Looked at @potter"],
    [toolStep(tool("read_transcript", { video: "123" }, {}), keep, author), "Read a transcript by @potter"],
    [toolStep(tool("inspect_video", { video: "123" }, {}), keep, author), "Watched a video by @potter"],
    [toolStep(tool("finish", {}, { accepted: true }), keep, author), "Wrote the answer"],
    [toolStep(tool("finish", {}, { accepted: false, failed_claims: [] }), keep, author), "Sent the answer back to fix its claims"],
    [toolStep(tool("look_up_profiles", {}, { profiles: { potter: "fetched" }, read: 1 }), keep, author), "Read the follower counts of the creators in the answer"],
    [toolStep(tool("look_up_profiles", {}, { countries: { potter: "found" }, countries_found: 1 }), keep, author), "Read where the creators in the answer are based"],
    [toolStep(tool("look_up_profiles", {}, { profiles: { potter: "fetched" }, read: 1, countries: { potter: "found" }, countries_found: 1 }), keep, author), "Read the follower counts and home countries of the creators in the answer"],
    [toolStep(tool("look_up_profiles", {}, { countries: { potter: "failed" }, countries_found: 0, error: "nothing could be read" }), keep, author), "Could not read where the creators are based"],
    [toolStep(tool("search_videos", { query: "pottery wheel", platform: "instagram" }, { new_videos: 3 }), keep, author), "Searched Instagram Reels"],
    [toolStep(tool("search_videos", { query: "pottery wheel", platform: "tiktok" }, { new_videos: 3 }), keep, author), "Searched TikTok"],
    [toolStep(tool("inspect_creator", { handle: "potter", platform: "instagram" }, { followers: 10 }), keep, author), "Looked at Instagram creator @potter"],
    [toolStep(tool("inspect_creator", { handle: "potter", platform: "tiktok" }, { followers: 10 }), keep, author), "Looked at @potter"],
    [toolStep(tool("read_transcript", { video: "reel:DXHRGxvzdVo" }, {}), keep, author), "Read the transcript of a reel by @potter"],
    [toolStep(tool("inspect_video", { video: "reel:DXHRGxvzdVo" }, {}), keep, author), "Watched a reel by @potter"],
    [verifyStep(call), "Checked the answer against the evidence"],
    [verifyStep({ ...call, ok: false }), "Could not check the answer against the evidence"],
    [gateStep(call), "Checked the text for contact details"],
    [gateStep({ ...call, ok: false }), "Could not check the text for contact details"],
    [unconfirmedStep(0), "Nothing it found could be confirmed"],
  ];
  expect(cases.map(([s]) => shown(s))).toEqual(cases.map(([, label]) => label));
});

// Hashtag, slideshow and comment steps (2026-12-06): the tag and the query are the run's words and never reach a live step.
test("hashtag, slideshow and sampled-comment steps get a live label that names the kind of step and never its words", () => {
  const cases: [DisplayStep, string][] = [
    [toolStep(tool("search_hashtag", { hashtag: "#mealprep" }, { new_videos: 3 }), keep, author), "Searched TikTok hashtag"],
    [toolStep(tool("search_hashtag", { hashtag: "mealprep", platform: "instagram" }, { new_videos: 3 }), keep, author), "Searched Instagram hashtag"],
    [toolStep(tool("search_hashtag", {}, { new_videos: 0 }), keep, author), "Searched TikTok hashtag"],
    [toolStep(tool("search_hashtag", { platform: "instagram" }, { new_videos: 0 }), keep, author), "Searched Instagram hashtag"],
    [toolStep(tool("search_videos", { query: "#mealprep" }, { new_videos: 3 }), keep, author), "Searched TikTok"],
    [toolStep(tool("search_photos", { query: "meal plan app" }, { new_videos: 2 }), keep, author), "Searched TikTok slideshows"],
    [toolStep(tool("search_photos", {}, { new_videos: 0 }), keep, author), "Searched TikTok slideshows"],
    [toolStep(tool("read_comments", { video: "123" }, { comments: [] }), keep, author), "Read sampled comments on a video by @potter"],
    [toolStep(tool("read_comments", { video: "reel:DXHRGxvzdVo" }, { comments: [] }), keep, author), "Read sampled comments on a reel by @potter"],
    [toolStep(tool("read_comments", { video: "123" }, { comments: [], format: "photo_slideshow" }), keep, author), "Read sampled comments on a slideshow by @potter"],
    [toolStep(tool("read_comments", { video: "https://www.tiktok.com/@potter/photo/123" }, { comments: [] }), keep, author), "Read sampled comments on a slideshow by @potter"],
    [toolStep(tool("inspect_video", { video: "123" }, { format: "photo_slideshow" }), keep, author), "Watched a slideshow by @potter"],
    [toolStep(tool("inspect_video", { video: "https://www.tiktok.com/@potter/photo/123" }, {}), keep, author), "Watched a slideshow by @potter"],
  ];
  const labels = cases.map(([s]) => shown(s));
  expect(labels).toEqual(cases.map(([, label]) => label));
  expect(labels.join(" ")).not.toMatch(/mealprep|meal plan/);
});

test("a check or answer step worded in a way the web does not list shows a plain label, never the core's words", () => {
  const base = { detail: null, failed: false, handle: null, atMs: 0, ms: 1, costUsd: 0 };
  expect(shown({ ...base, kind: "check", label: "Checked something new" })).toBe("Ran a check");
  expect(shown({ ...base, kind: "answer", label: "Searched \"pottery wheel\"" })).toBe("Worked on the answer");
});

test("a live step keeps only the code's fixed reason a step did not run on Instagram, never a search's words or counts", () => {
  const live = (s: DisplayStep) => liveProgress([{ step: s, spentUsd: 0, limitUsd: 0.1, elapsedMs: 0 }])[0]!.step;
  const refused = live(toolStep(tool("search_videos", { query: "matcha", platform: "instagram" }, { platform_refused: "instagram" }), keep, author));
  expect(refused).toMatchObject({ label: "Searched Instagram Reels", detail: "Not run: Instagram allowance reached" });
  expect(live(toolStep(tool("search_videos", { query: "matcha", platform: "tiktok" }, { new_videos: 3 }), keep, author)).detail).toBeNull();
});
