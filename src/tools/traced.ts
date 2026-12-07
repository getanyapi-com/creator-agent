import type { DataClient } from "../anyapi.ts";
import { meteredSpender, type Spender } from "../budget.ts";
import type { EvidenceStore } from "../evidence.ts";
import { creatorRef } from "../finish/evidenceRef.ts";
import type { TraceToolCall } from "../trace.ts";
import type { ToolContext, ToolResult } from "./context.ts";
import { runResearchTool } from "./dispatch.ts";

/** The store as one tool call sees it: every row the call puts is named, as the answer cites it. */
export function recordingStore(store: EvidenceStore, fetched: Set<string>): EvidenceStore {
  return {
    putVideo: (row) => {
      const stored = store.putVideo(row);
      fetched.add(stored.id);
      return stored;
    },
    getVideo: (id) => store.getVideo(id),
    putCreator: (row) => {
      store.putCreator(row);
      const platform = row.platform ?? "tiktok";
      const stored = store.getCreator(row.handle, platform);
      if (stored) fetched.add(creatorRef(platform, stored.handle));
    },
    getCreator: (handle, platform) => store.getCreator(handle, platform),
    putCountry: (row) => store.putCountry(row),
    getCountry: (handle, platform) => store.getCountry(handle, platform),
    putTranscript: (row) => {
      store.putTranscript(row);
      fetched.add(`t:${row.videoId}`);
    },
    getTranscript: (videoId) => store.getTranscript(videoId),
    putWatch: (row) => {
      store.putWatch(row);
      fetched.add(`w:${row.videoId}`);
    },
    getWatch: (videoId) => store.getWatch(videoId),
    putComments: (row) => {
      store.putComments(row);
      fetched.add(`c:${row.videoId}`);
    },
    getComments: (videoId) => store.getComments(videoId),
    videosBy: (handle, platform) => store.videosBy(handle, platform),
    snapshot: () => store.snapshot(),
  };
}

/** The data client as one tool call sees it: every call reserved and settled through that call's meter. */
function meteredClient(client: DataClient, spend: Spender): DataClient {
  return {
    calls: client.calls,
    available: (endpoint) => client.available(endpoint),
    allowanceLeft: (platform) => client.allowanceLeft(platform),
    run: (endpoint, input, _spender, options) => client.run(endpoint, input, spend, options),
  };
}

/**
 * Runs one research tool and traces it with the evidence ids it fetched, when it started (`startedMs`,
 * since the run began) and what it cost the question, its data calls and any model call inside it.
 */
export function runTracedTool(ctx: ToolContext, name: string, args: string, startedMs: number): Promise<TraceToolCall> {
  return runTraced(ctx, name, args, startedMs, (stepCtx) => runResearchTool(stepCtx, name, args));
}

/** Runs one step of the code's own (`work`) metered and traced as a tool call named `name`. */
export async function runTraced(ctx: ToolContext, name: string, args: string, startedMs: number, work: (stepCtx: ToolContext) => Promise<ToolResult>): Promise<TraceToolCall> {
  const started = Date.now();
  const fetched = new Set<string>();
  let costUsd = 0;
  const spend = meteredSpender(ctx.spend, (usd) => (costUsd += usd));
  const stepCtx: ToolContext = { ...ctx, spend, anyapi: meteredClient(ctx.anyapi, spend), store: recordingStore(ctx.store, fetched) };
  const result = await work(stepCtx);
  return { name, args, result, startedMs, ms: Date.now() - started, costUsd, fetched: [...fetched] };
}
