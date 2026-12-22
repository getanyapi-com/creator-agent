import { describe, expect, it, vi } from "vitest";
import { contactsIn } from "../bench/score/contactDetector.ts";
import { runAgent } from "../src/agent.ts";
import { Budget } from "../src/budget.ts";
import { MemoryContactStore } from "../src/contactStore.ts";
import type { VideoRow } from "../src/evidence.ts";
import type { ChatModel, ChatRequest, Completion } from "../src/llm.ts";
import { MODEL_MAX_TOKENS, MODEL_TIMEOUT_MS } from "../src/limits.ts";
import { GEMINI_VIDEO_TOKENS_PER_SECOND, MUSE_VIDEO_TOKENS_PER_SECOND, videoBoundUsd } from "../src/modelCost.ts";
import { cleanWatch, watchForModel } from "../src/tools/inspectVideo.ts";
import { fakeAnyApi, ScriptedModel, searchRow, services, toolCall } from "./fakes.ts";
import { fetchVideoFile } from "../src/video/fetchVideo.ts";
import { MAX_ORIGINAL_BYTES, MAX_WATCH_SECONDS } from "../src/video/limits.ts";
import { WATCH_PROMPT, watchVideo } from "../src/video/watch.ts";

// ffmpeg cannot downscale the fake bytes these tests fetch, so the downscale step hands back a stand-in copy.
vi.mock("../src/video/downscale.ts", () => ({ downscaleVideo: async () => new Uint8Array(5) }));

describe("fetchVideoFile", () => {
  const file = (bytes: number, headers: Record<string, string> = {}) => new Response(new Uint8Array(bytes), { status: 200, headers });

  it("fetches from a TikTok media host over https", async () => {
    const seen: string[] = [];
    const res = await fetchVideoFile("https://v16m.tiktokcdn-us.com/a.mp4", async (url) => {
      seen.push(String(url));
      return file(10);
    });
    expect(res).toMatchObject({ ok: true });
    expect(seen).toEqual(["https://v16m.tiktokcdn-us.com/a.mp4"]);
  });

  it("refuses any other host, plain http, or a lookalike domain, without fetching", async () => {
    let fetched = 0;
    const count = async () => {
      fetched += 1;
      return file(10);
    };
    for (const url of ["https://evil.example/a.mp4", "http://v16m.tiktokcdn-us.com/a.mp4", "https://tiktokcdn-us.com.evil.io/a.mp4", "https://eviltiktokcdn.com/a", "https://169.254.169.254/latest"]) {
      expect((await fetchVideoFile(url, count)).ok).toBe(false);
    }
    expect(fetched).toBe(0);
  });

  it("follows TikTok's own play link to its media host, and fetches no other page of tiktok.com", async () => {
    const play = "https://www.tiktok.com/aweme/v1/play/?video_id=1";
    const site = async (url: string | URL | Request) => (String(url) === play ? new Response(null, { status: 302, headers: { location: "https://v16m-default.tiktokcdn-us.com/a.mp4" } }) : file(10));
    expect(await fetchVideoFile(play, site)).toMatchObject({ ok: true });
    for (const url of ["https://www.tiktok.com/@a/video/1", "https://www.tiktok.com.evil.io/aweme/v1/play/?a", "http://www.tiktok.com/aweme/v1/play/?a"]) expect((await fetchVideoFile(url, site)).ok).toBe(false);
  });

  it("follows a redirect to another media host but refuses one to any other host", async () => {
    const hop = (to: string) => new Response(null, { status: 302, headers: { location: to } });
    const ok = await fetchVideoFile("https://v16.tokcdn.com/a", async (url) => (new URL(String(url)).hostname === "v16.tokcdn.com" ? hop("https://v16m.tiktokcdn-us.com/b") : file(10)));
    expect(ok.ok).toBe(true);
    const seen: string[] = [];
    const bad = await fetchVideoFile("https://v16.tokcdn.com/a", async (url) => {
      seen.push(String(url));
      return hop("http://169.254.169.254/latest/meta-data");
    });
    expect(bad).toEqual({ ok: false, error: "the file is not on a TikTok media host" });
    expect(seen).toHaveLength(1);
  });

  it("takes an original over the old 7 MB limit, which only the removed path needed (round 4, D4)", async () => {
    expect(await fetchVideoFile("https://v16m.tiktokcdn-us.com/a", async () => file(8_000_000))).toMatchObject({ ok: true });
    expect(MAX_ORIGINAL_BYTES).toBe(186_612 * MAX_WATCH_SECONDS);
  });

  it("refuses a file larger than the downscale step needs, by its header or by what arrives, marked as too large", async () => {
    const declared = await fetchVideoFile("https://v16m.tiktokcdn-us.com/a", async () => file(10, { "content-length": String(MAX_ORIGINAL_BYTES + 1) }));
    expect(declared.ok).toBe(false);
    const streamed = await fetchVideoFile("https://v16m.tiktokcdn-us.com/a", async () => file(MAX_ORIGINAL_BYTES + 1));
    expect(streamed).toMatchObject({ ok: false, tooLarge: true });
    expect(contactsIn(JSON.stringify([declared, streamed].map((f) => !f.ok && f.error)))).toEqual([]);
  });

  it("asks the fetch to time out", async () => {
    let signal: AbortSignal | null | undefined;
    await fetchVideoFile("https://v16m.tiktokcdn-us.com/a", async (_url, init) => {
      signal = init?.signal;
      return file(1);
    });
    expect(signal).toBeInstanceOf(AbortSignal);
  });
});

class VideoModel implements ChatModel {
  readonly calls: string[] = [];
  readonly requests: ChatRequest[] = [];
  readonly #replies: Record<string, string | Error>;
  readonly #costUsd: number;

  readonly #promptTokens: Record<string, number>;

  constructor(replies: Record<string, string | Error>, costUsd = 0.000004, promptTokens: Record<string, number> = {}) {
    this.#replies = replies;
    this.#costUsd = costUsd;
    this.#promptTokens = promptTokens;
  }

  async complete(model: string, request: ChatRequest): Promise<Completion> {
    const part = (request.messages[0]?.content as { type: string }[])[1];
    this.calls.push(`${model} ${part?.type ?? ""} ${request.timeoutMs}`);
    this.requests.push(request);
    const reply = this.#replies[model] ?? "";
    if (reply instanceof Error) throw reply;
    return { content: reply, toolCalls: [], costUsd: this.#costUsd, finishReason: "stop", promptTokens: this.#promptTokens[model] ?? null };
  }
}

const prices = { q: { promptUsd: 1.5e-7, completionUsd: 4.7e-7 }, g: { promptUsd: 1.2e-7, completionUsd: 4.75e-7 } };
const models = { primary: "q", fallback: "g" };
const watchJson = JSON.stringify({ observations: [{ at: "0:00", what: "a desk" }], on_screen_text: [], looked_at: "the video", hypothesis: "a guess" });

function counted(bytes: Uint8Array | null) {
  const made = { count: 0 };
  return { made, downscale: async () => ((made.count += 1), bytes) };
}

describe("watchVideo", () => {
  const bounds = (seconds: number) => ({
    gemini: videoBoundUsd(prices, "q", Buffer.byteLength(WATCH_PROMPT), seconds, MODEL_MAX_TOKENS, GEMINI_VIDEO_TOKENS_PER_SECOND),
    muse: videoBoundUsd(prices, "g", Buffer.byteLength(WATCH_PROMPT), seconds, MODEL_MAX_TOKENS, MUSE_VIDEO_TOKENS_PER_SECOND),
  });

  it("bounds each video call before it runs from the video's length and refuses one that does not fit", async () => {
    const { gemini, muse } = bounds(60);
    expect(gemini).toBeGreaterThan(0.4 * (99 * 60 * 1.5e-7 + MODEL_MAX_TOKENS * 4.7e-7));
    const llm = new VideoModel({ g: watchJson, q: watchJson });
    const budget = new Budget(Math.min(gemini, muse) / 2);
    const out = await watchVideo({ llm, budget, prices, ...counted(new Uint8Array(5)), seconds: 60, models });
    expect(out).toMatchObject({ error: expect.stringContaining("budget has no room") });
    expect(llm.calls).toEqual([]);
    expect(budget.spentUsd).toBe(0);
  });

  it("has Gemini watch the downscaled copy first as an image_url part and settles at the billed cost", async () => {
    const llm = new VideoModel({ g: watchJson, q: watchJson });
    const budget = new Budget(1);
    const out = await watchVideo({ llm, budget, prices, ...counted(new Uint8Array(5)), seconds: 30, models });
    expect(out).toMatchObject({ model: "q", fallbackReason: null });
    expect(llm.calls).toEqual([`q image_url ${MODEL_TIMEOUT_MS}`]);
    expect(budget.modelUsd).toBeCloseTo(0.000004, 12);
  });

  it("asks both models for JSON and has Muse watch the same downscaled copy as a video_url part when Gemini fails, downscaling once", async () => {
    const llm = new VideoModel({ q: new Error("timed out"), g: watchJson });
    const small = counted(new Uint8Array([1, 2, 3]));
    const out = await watchVideo({ llm, budget: new Budget(1), prices, ...small, seconds: 30, models });
    expect(out).toMatchObject({ model: "g", fallbackReason: expect.stringContaining("timed out") });
    expect(llm.calls).toEqual([`q image_url ${MODEL_TIMEOUT_MS}`, `g video_url ${MODEL_TIMEOUT_MS}`]);
    expect(llm.requests.map((r) => r.json)).toEqual([true, true]);
    expect(llm.requests.map((r) => (r.messages[0]?.content as { type: string; text?: string }[])[0]?.text)).toEqual([WATCH_PROMPT, WATCH_PROMPT]);
    const url = `data:video/mp4;base64,${Buffer.from([1, 2, 3]).toString("base64")}`;
    const [first, second] = llm.requests.map((r) => (r.messages[0]?.content as unknown[])[1]);
    expect(first).toEqual({ type: "image_url", image_url: { url } });
    expect(second).toEqual({ type: "video_url", video_url: { url } });
    expect(small.made.count).toBe(1);
  });

  it("falls back on an unreadable Gemini reply, both held at the agent's output limit", async () => {
    const llm = new VideoModel({ q: "not json", g: watchJson });
    const out = await watchVideo({ llm, budget: new Budget(1), prices, ...counted(new Uint8Array(5)), seconds: 30, models });
    expect(out).toMatchObject({ model: "g", fallbackReason: expect.stringContaining("not the JSON") });
    expect(llm.requests.map((r) => r.maxTokens)).toEqual([MODEL_MAX_TOKENS, MODEL_MAX_TOKENS]);
  });

  it("calls neither model when there is no downscaled copy", async () => {
    const llm = new VideoModel({ q: watchJson, g: watchJson });
    const out = await watchVideo({ llm, budget: new Budget(1), prices, downscale: async () => { throw new Error("ffmpeg failed"); }, seconds: 30, models });
    expect(out).toEqual({ error: "no downscaled copy for the video model" });
    expect(llm.calls).toEqual([]);
  });

  it("reserves Gemini at its measured video tokens per second and Muse at its own, each with the agent's output limit", async () => {
    const { gemini, muse } = bounds(60);
    const prompt = Buffer.byteLength(WATCH_PROMPT);
    expect(gemini).toBeCloseTo(0.4 * ((prompt + 99 * 60) * 1.5e-7 + MODEL_MAX_TOKENS * 4.7e-7), 12);
    expect(muse).toBeCloseTo(0.4 * ((prompt + 175 * 60) * 1.2e-7 + MODEL_MAX_TOKENS * 4.75e-7), 12);
    const failing = () => new VideoModel({ q: new Error("timed out"), g: watchJson }, 0);
    const exact = await watchVideo({ llm: failing(), budget: new Budget(gemini), prices, ...counted(new Uint8Array(5)), seconds: 60, models });
    expect(exact).toMatchObject({ error: expect.stringContaining("timed out") });
    const short = await watchVideo({ llm: failing(), budget: new Budget(gemini * 0.99), prices, ...counted(new Uint8Array(5)), seconds: 60, models });
    expect(short).toMatchObject({ error: expect.stringContaining("budget has no room") });
    const both = await watchVideo({ llm: failing(), budget: new Budget(gemini + muse), prices, ...counted(new Uint8Array(5)), seconds: 60, models });
    expect(both).toMatchObject({ model: "g" });
    const tight = await watchVideo({ llm: failing(), budget: new Budget(gemini + muse / 2), prices, ...counted(new Uint8Array(5)), seconds: 60, models });
    expect(tight).toMatchObject({ error: expect.stringContaining("budget has no room") });
  });

  it("treats a reply billed only the prompt's tokens as a failure, but takes a 3 s Gemini clip", async () => {
    const noVideo = JSON.stringify({ observations: [{ at: "0:00", what: "No video content was accessible." }] });
    const llm = new VideoModel({ q: new Error("timed out"), g: noVideo }, 0.000004, { g: 130 });
    const out = await watchVideo({ llm, budget: new Budget(1), prices, ...counted(new Uint8Array(5)), seconds: 30, models });
    expect(out).toMatchObject({ error: expect.stringContaining("did not receive the video") });
    const textOnly = new VideoModel({ q: watchJson, g: watchJson }, 0.000004, { q: 130, g: 130 });
    expect(await watchVideo({ llm: textOnly, budget: new Budget(1), prices, ...counted(new Uint8Array(5)), seconds: 3, models })).toMatchObject({ error: expect.stringContaining("q: did not receive the video") });
    const clip = new VideoModel({ q: watchJson }, 0.000004, { q: 420 });
    expect(await watchVideo({ llm: clip, budget: new Budget(1), prices, ...counted(new Uint8Array(5)), seconds: 3, models })).toMatchObject({ model: "q", fallbackReason: null });
  });
});

describe("inspect_video and the longest video measured (round 4, D4)", () => {
  it("reports a video longer than the longest measured as too long to watch, before downloading the file", async () => {
    const api = fakeAnyApi({
      "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340)] }),
      "tiktok.video_download": () => ({ sdVideoUrl: "https://v16m.tiktokcdn-us.com/a.mp4", durationSeconds: MAX_WATCH_SECONDS + 1 }),
    });
    const model = new ScriptedModel([() => [toolCall("s", "search_videos", { query: "x" })], () => [toolCall("w", "inspect_video", { video: "721" })], () => [toolCall("f", "finish", { answer: "Done." })]]);
    const out = await runAgent("Find study creators", { kind: "free" }, services(api.make, model));
    expect(out.trace[1]?.toolCalls[0]?.result).toMatchObject({ too_long: true, error: "too long to watch" });
  });
});

describe("inspect_video and the instance's video slots", () => {
  it("downloads the file and has it watched inside one slot, and gives the slot back when the watch ends", async () => {
    const api = fakeAnyApi({
      "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340)] }),
      "tiktok.video_download": () => ({ sdVideoUrl: "https://v16m.tiktokcdn-us.com/a.mp4", durationSeconds: 10 }),
    });
    const events: string[] = [];
    let inSlot = false;
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      events.push(`file fetched ${inSlot ? "inside" : "outside"} the slot`);
      return new Response(new Uint8Array(100));
    };
    const agent = new ScriptedModel([() => [toolCall("s", "search_videos", { query: "x" })], () => [toolCall("w", "inspect_video", { video: "721" })], () => [toolCall("f", "finish", { answer: "Done." })]]);
    const llm: ChatModel = {
      complete: async (model, request) => {
        if (model !== "fake-video") return agent.complete(model, request);
        events.push(`watched ${inSlot ? "inside" : "outside"} the slot`);
        return { content: watchJson, toolCalls: [], finishReason: "stop", promptTokens: 10_000, completionTokens: 10 } as Completion;
      },
    };
    const videoSlot = async <R,>(work: () => Promise<R>): Promise<R> => {
      events.push("slot taken");
      inSlot = true;
      try {
        return await work();
      } finally {
        inSlot = false;
        events.push("slot given back");
      }
    };
    try {
      const out = await runAgent("Find study creators", { kind: "free" }, { ...services(api.make, llm), videoSlot });
      expect(out.trace[1]?.toolCalls[0]?.result).toMatchObject({ watched_by: "fake-video" });
    } finally {
      globalThis.fetch = realFetch;
    }
    expect(events).toEqual(["slot taken", "file fetched inside the slot", "watched inside the slot", "slot given back"]);
  });
});

describe("inspect_video when both video models fail", () => {
  it("offers the transcript instead", async () => {
    const api = fakeAnyApi({
      "tiktok.search_keyword": () => ({ videos: [searchRow("721", "amber", 340)] }),
      "tiktok.video_download": () => ({ sdVideoUrl: "https://v16m.tiktokcdn-us.com/a.mp4", durationSeconds: 10 }),
    });
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(new Uint8Array(100));
    const agent = new ScriptedModel([() => [toolCall("s", "search_videos", { query: "x" })], () => [toolCall("w", "inspect_video", { video: "721" })], () => [toolCall("f", "finish", { answer: "Done." })]]);
    const llm: ChatModel = {
      complete: async (model, request) => {
        if (!model.startsWith("fake-video")) return agent.complete(model, request);
        throw new Error("timed out");
      },
    };
    try {
      const out = await runAgent("Find study creators", { kind: "free" }, services(api.make, llm));
      expect(out.trace[1]?.toolCalls[0]?.result).toMatchObject({ error: expect.stringContaining("video models failed"), instead: "read_transcript gives what is said in it" });
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe("what the video model writes", () => {
  it("is cleaned before it is stored, shown or passed to the agent model", () => {
    const video = { id: "1", author: "ann" } as VideoRow;
    const contacts = new MemoryContactStore();
    const watched = {
      model: "q",
      fallbackReason: null,
      observations: [{ at: "0:01", what: "Text on screen: email ann@example.com or call 555 123 4567" }],
      onScreenText: [{ at: "0:02", what: "ig: annstudies | annstudies.com" }],
      lookedAt: "the video",
      hypothesis: "visit www.annstudies.net",
    };
    const row = cleanWatch(video, watched, contacts);
    const shown = watchForModel(row, video);
    expect(contactsIn(JSON.stringify(row))).toEqual([]);
    expect(contactsIn(JSON.stringify(shown))).toEqual([]);
    expect(contacts.count()).toBe(5);
    // Kept privately, but an email seen in a video is not on the creator's profile, so it is no public email.
    expect(contacts.hasEmail("ann")).toBe(false);
  });
});
