import type { FetchFn } from "../anyapi.ts";
import { isMediaUrl } from "../mediaUrl.ts";
import { MAX_ORIGINAL_BYTES } from "./limits.ts";

/** Same per-call timeout as the data client: a stuck download is ended, not waited on. */
export const DOWNLOAD_TIMEOUT_MS = 120_000;

/** The Fetch standard's redirect limit, kept while each hop is checked by hand. */
const MAX_REDIRECTS = 20;

/** TikTok's own link to a video's file, which some sources give: it redirects to a media host. */
const TIKTOK_PLAY_LINK = "https://www.tiktok.com/aweme/v1/play/?";

/** A failure carries the body bytes it read before stopping, so a caller with an aggregate limit can count them. */
export type Fetched = { ok: true; bytes: Uint8Array } | { ok: false; error: string; tooLarge?: true; bytesRead?: number };

const TOO_LARGE = { ok: false, error: "the file is larger than the video path can use", tooLarge: true } as const;

async function readCapped(res: Response, maxBytes: number): Promise<Fetched> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return TOO_LARGE;
  const reader = res.body?.getReader();
  if (!reader) return { ok: false, error: "the file had no body" };
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { ...TOO_LARGE, bytesRead: total };
      }
      chunks.push(value);
    }
  } catch (err) {
    return { ok: false, error: `the file could not be fetched: ${err instanceof Error ? err.message : String(err)}`, bytesRead: total };
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  return { ok: true, bytes };
}

/**
 * Fetches a video file only from a TikTok media host, or TikTok's play link, over https, following redirects only to
 * such hosts, up to `maxBytes`: what the downscale step needs (round 4, D4); the bench's video comparison measures larger files too.
 */
export async function fetchVideoFile(url: string, fetchFn: FetchFn = fetch, maxBytes = MAX_ORIGINAL_BYTES): Promise<Fetched> {
  const signal = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
  let next = url;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      if (!isMediaUrl(next) && !next.startsWith(TIKTOK_PLAY_LINK)) return { ok: false, error: "the file is not on a TikTok media host" };
      const res = await fetchFn(next, { redirect: "manual", signal });
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get("location");
        await res.body?.cancel();
        if (!location) return { ok: false, error: "a redirect had no location" };
        next = new URL(location, next).href;
        continue;
      }
      if (!res.ok) return { ok: false, error: `the file host answered HTTP ${res.status}` };
      return await readCapped(res, maxBytes);
    }
    return { ok: false, error: "too many redirects" };
  } catch (err) {
    return { ok: false, error: `the file could not be fetched: ${err instanceof Error ? err.message : String(err)}` };
  }
}
