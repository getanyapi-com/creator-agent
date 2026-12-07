import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { CALL_TIMEOUT_MS } from "../../../../src/anyapi.ts";
import { normalizeSlide, SLIDE_MAX_BYTES } from "../../../../src/video/watchSlides.ts";
import { db } from "@/db";
import { runMedia, runs } from "@/db/schema";
import { within } from "@/server/within";
import { avatarName, coverName } from "@/data/platform";
import type { DisplayRun } from "./displayTypes";
import { isRunId, markMediaSaved } from "./store";

/**
 * A run's saved avatars and covers, as bytes in `run_media`. A finished run saved 0 to 34 images in the
 * dev build (web/.data/runs, 10 runs, 2026-11-22): 7 KB to 315 KB each, median 34 KB, at most 1.3 MB a
 * run, a size Postgres keeps in a row without trouble. lurk keeps no images (its avatars are Reddit's own
 * links, `src/lib/redditAvatar.ts`); TikTok's links expire within hours, so these must be kept.
 */

/** Image types a browser shows, and the extension each is saved under. */
const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
};

const SAFE_NAME = /^[A-Za-z0-9._-]+$/;
const SAVED_FILE = /^(?:avatar|video)-[A-Za-z0-9._-]+\.[a-z]+$/;

interface Wanted {
  name: string;
  url: string;
}

/**
 * Every avatar and cover the display object links, close creators' included, named by `avatarName` and `coverName`
 * (avatar-<handle> and video-<id> on TikTok, avatar-ig-<handle> and video-ig-<shortcode> on Instagram). The core
 * has already checked each link is https on a TikTok or Instagram media host when it read the row (`src/ingest.ts`).
 * A pattern's videos are among them; on a run saved before patterns carried rows, those have no cover to save.
 */
function wanted(display: DisplayRun): Wanted[] {
  const items: Wanted[] = [];
  const add = (name: string, url: string | null) => {
    if (url && SAFE_NAME.test(name) && !items.some((item) => item.name === name)) items.push({ name, url });
  };
  for (const creator of [...display.creators, ...(display.close ?? [])]) {
    add(avatarName(creator.platform ?? "tiktok", creator.handle), creator.avatarUrl);
    add(coverName(creator.proofVideo.id), creator.proofVideo.imageUrl);
  }
  for (const video of [...display.videos, ...display.patterns.flatMap((p) => p.videos ?? [])]) add(coverName(video.id), video.imageUrl);
  return items;
}

/** Types a HEIC may arrive under: its own, and the untyped one TikTok's photo hosts also send. */
const CONVERTED = new Set(["image/heic", "image/heif", "application/octet-stream"]);
/** Major brands of an ISOBMFF file that holds a HEIC or HEIF image, which no browser shows. */
const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "mif1", "msf1"]);

/** True for a HEIC or HEIF file, whatever it was served as: TikTok sends slideshow covers so behind a .jpeg name and an image/jpeg type. */
export function isHeic(bytes: Uint8Array): boolean {
  const ascii = (from: number) => Buffer.from(bytes.subarray(from, from + 4)).toString("ascii");
  return bytes.length >= 12 && ascii(4) === "ftyp" && HEIC_BRANDS.has(ascii(8));
}

interface SavedImage {
  type: string;
  ext: string;
  bytes: Buffer;
}

/**
 * An image a browser shows, from bytes served as `type`: kept as they are when they are one already, turned into a
 * JPEG when they are a HEIC (`normalizeSlide`, as the core reads a slide), else null (an error page, a type no
 * browser shows, a file larger than a slide may be).
 */
export async function browserImage(type: string, bytes: Buffer): Promise<SavedImage | null> {
  if (bytes.length > SLIDE_MAX_BYTES) return null;
  const ext = EXTENSIONS[type];
  const heic = isHeic(bytes);
  if (ext !== undefined && !heic) return { type, ext, bytes };
  if (ext === undefined && !CONVERTED.has(type)) return null;
  const jpeg = await normalizeSlide(bytes);
  return jpeg === null ? null : { type: "image/jpeg", ext: "jpg", bytes: Buffer.from(jpeg) };
}

/** One image as a browser shows it, or null for an answer that is not one. */
async function download(url: string, signal: AbortSignal): Promise<SavedImage | null> {
  const res = await fetch(url, { signal });
  const type = (res.headers.get("content-type") ?? "").split(";")[0]?.trim() ?? "";
  if (!res.ok || Number(res.headers.get("content-length") ?? 0) > SLIDE_MAX_BYTES) return null;
  return browserImage(type, Buffer.from(await res.arrayBuffer()));
}

async function save(id: string, item: Wanted): Promise<void> {
  // Each image, headers and whole body, ends within the core's deadline for one AnyAPI data call (`CALL_TIMEOUT_MS`,
  // src/anyapi.ts), so one that never finishes falls back like a failed one and the save goes on to the next.
  const signal = AbortSignal.timeout(CALL_TIMEOUT_MS);
  try {
    const image = await within(signal, download(item.url, signal));
    if (image === null) return;
    await db().insert(runMedia).values({ runId: id, file: `${item.name}.${image.ext}`, type: image.type, bytes: image.bytes }).onConflictDoNothing();
  } catch {
    // A missing image falls back to an initial or a neutral tile, as for the recorded answers.
  }
}

/** Runs whose images this process saved but could not mark saved; the next read marks them (`retryMediaMark`). */
const unmarked = new Set<string>();

async function markSaved(id: string): Promise<void> {
  try {
    await markMediaSaved(id);
  } catch (err) {
    unmarked.add(id);
    throw err;
  }
  unmarked.delete(id);
}

/** Every run of the thread `id` belongs to, removed ones too: its first question and each follow-up. */
async function threadIds(id: string): Promise<string[]> {
  const [run] = await db().select({ parentId: runs.parentId }).from(runs).where(eq(runs.id, id));
  const rootId = run?.parentId ?? id;
  const rows = await db().select({ id: runs.id }).from(runs).where(or(eq(runs.id, rootId), eq(runs.parentId, rootId)));
  return rows.map((row) => row.id);
}

/**
 * Saves the answer's images while their TikTok links still work (they expire within hours), skipping any
 * already saved for any turn of its thread, then marks the save finished. Runs after the answer is saved, so a slow
 * image host never holds the page; what is not saved yet, or whose link has expired, falls back.
 */
export async function saveMedia(id: string, display: DisplayRun): Promise<void> {
  const byRun = await savedMedia(await threadIds(id));
  const saved = new Set([...byRun.values()].flatMap((media) => Object.keys(media)));
  for (const item of wanted(display)) if (!saved.has(item.name)) await save(id, item);
  await markSaved(id);
}

/** Marks a run's image save finished when this process saved its images but could not mark it; true when it did now. */
export async function retryMediaMark(id: string): Promise<boolean> {
  if (!unmarked.has(id)) return false;
  await markSaved(id);
  return true;
}

/** The URLs the app serves each run's saved images at, by run and by name without extension. */
export async function savedMedia(ids: string[]): Promise<Map<string, Record<string, string>>> {
  const byRun = new Map<string, Record<string, string>>(ids.map((id) => [id, {}]));
  if (ids.length === 0) return byRun;
  const rows = await db().select({ runId: runMedia.runId, file: runMedia.file }).from(runMedia).where(inArray(runMedia.runId, ids));
  for (const { runId, file } of rows) {
    const media = byRun.get(runId);
    if (media !== undefined) media[file.replace(/\.[a-z]+$/, "")] = `/api/media/${runId}/${file}`;
  }
  return byRun;
}

/**
 * One thread's saved images by name, from its turns' ids oldest first: a later turn's copy of a name wins, and an
 * image only an earlier turn saved is still found, for a link of a later turn's that has expired.
 */
export async function savedMediaForThread(runIds: string[]): Promise<Record<string, string>> {
  const byRun = await savedMedia(runIds);
  return Object.assign({}, ...runIds.map((id) => byRun.get(id) ?? {})) as Record<string, string>;
}

/** A run's thread's first question: the run itself, or the one it follows up. */
const root = alias(runs, "root");

/**
 * A saved image's bytes and type, or null for anything that is not one of this run's saved images, or whose run
 * or thread is removed. Visibility is the thread's: a public thread's images are public, a follow-up's paid from a
 * wallet too; a wallet thread's are private like the thread, and only its asker gets them.
 */
export async function readMedia(id: string, file: string, viewerId: string | null): Promise<{ bytes: Buffer; type: string } | null> {
  if (!isRunId(id) || !SAVED_FILE.test(file)) return null;
  const visible = viewerId === null ? eq(root.tier, "free") : or(eq(root.tier, "free"), eq(root.askerId, viewerId));
  const [row] = await db()
    .select({ bytes: runMedia.bytes, type: runMedia.type })
    .from(runMedia)
    .innerJoin(runs, eq(runs.id, runMedia.runId))
    .innerJoin(root, eq(root.id, sql`coalesce(${runs.parentId}, ${runs.id})`))
    .where(and(eq(runMedia.runId, id), eq(runMedia.file, file), isNull(runs.removedAt), isNull(root.removedAt), visible));
  return row ?? null;
}
