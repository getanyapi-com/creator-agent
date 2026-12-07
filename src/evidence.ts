import { creatorKey, normalizeHandle, videoUrl, type MediaKind, type Platform } from "./platform.ts";

/**
 * Evidence rows: what the code fetched, cleaned of contact details. Every claim must point at one. A row
 * without `platform` is TikTok's: runs saved before Instagram have none.
 */
export interface VideoRow {
  platform?: Platform;
  /** Digits on TikTok, "reel:<shortcode>" on Instagram, so the two never collide. */
  id: string;
  /** A TikTok photo slideshow is "photo"; absent means a video, as on every row saved before slideshows. */
  kind?: MediaKind;
  author: string;
  url: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  createdUtc: number | null;
  region: string | null;
  paidLabel: boolean | null;
  isPinned: boolean | null;
  durationSeconds: number | null;
  caption: string;
  hashtags: string[];
  foundBy: string[];
  /** Cover image link on a TikTok or Instagram media host, for the web app; expires within hours; never sent to a model. */
  image: string | null;
}

export interface CreatorRow {
  platform?: Platform;
  handle: string;
  followers: number | null;
  likes: number | null;
  videoCount: number | null;
  verified: boolean | null;
  bio: string;
  /** Profile picture link on a TikTok or Instagram media host, for the web app; expires within hours; never sent to a model. */
  avatarUrl: string | null;
  hasPublicEmail: boolean;
  sampledVideoIds: string[];
  /**
   * True once the creator's recent posts were listed, even when none came back, so a later inspection never
   * buys the list again; absent on a profile read alone (a finish's lookup) and on rows saved before 2026-12-06.
   */
  postsSampled?: boolean;
}

/**
 * Where a creator's account says they are based (`tiktok.profile_region`, `instagram.account_about`), as a two-letter country code. Kept
 * apart from the profile row, so a profile written before or after it never replaces it and a creator known
 * only by this is never taken for one whose profile was read.
 */
export interface CountryRow {
  platform?: Platform;
  handle: string;
  country: string;
}

export interface TranscriptRow {
  videoId: string;
  text: string | null;
}

export interface CommentItem {
  /** Unknown when the network did not report it. */
  likes: number | null;
  text: string;
}

/** Comments sampled from one post, cleaned of contact details; `sampled` is how many were read before keeping these. */
export interface CommentsRow {
  videoId: string;
  sampled: number;
  comments: CommentItem[];
}

export interface Observation {
  at: string;
  what: string;
}

export interface WatchRow {
  videoId: string;
  model: string;
  /** Why the first video model did not answer, when the second one watched; null when the first did. */
  fallbackReason: string | null;
  observations: Observation[];
  onScreenText: Observation[];
  lookedAt: string;
  hypothesis: string;
}

export interface EvidenceSnapshot {
  videos: VideoRow[];
  creators: CreatorRow[];
  /** Absent on runs saved before 2026-12-05. */
  countries?: CountryRow[];
  transcripts: TranscriptRow[];
  watches: WatchRow[];
  /** Absent on runs saved before 2026-12-06. */
  comments?: CommentsRow[];
}

/**
 * Storage for evidence; the in-memory one below serializes to JSON, a database can replace it later. A creator
 * is named by platform and handle, TikTok when the platform is left out.
 */
export interface EvidenceStore {
  putVideo(row: VideoRow): VideoRow;
  getVideo(id: string): VideoRow | undefined;
  putCreator(row: CreatorRow): void;
  getCreator(handle: string, platform?: Platform): CreatorRow | undefined;
  putCountry(row: CountryRow): void;
  getCountry(handle: string, platform?: Platform): CountryRow | undefined;
  putTranscript(row: TranscriptRow): void;
  getTranscript(videoId: string): TranscriptRow | undefined;
  putWatch(row: WatchRow): void;
  getWatch(videoId: string): WatchRow | undefined;
  putComments(row: CommentsRow): void;
  getComments(videoId: string): CommentsRow | undefined;
  videosBy(handle: string, platform?: Platform): VideoRow[];
  snapshot(): EvidenceSnapshot;
}

export class MemoryEvidenceStore implements EvidenceStore {
  readonly #videos = new Map<string, VideoRow>();
  readonly #creators = new Map<string, CreatorRow>();
  readonly #countries = new Map<string, CountryRow>();
  readonly #transcripts = new Map<string, TranscriptRow>();
  readonly #watches = new Map<string, WatchRow>();
  readonly #comments = new Map<string, CommentsRow>();

  /** Keeps the newest non-empty value of each field and every query that found the video. */
  putVideo(row: VideoRow): VideoRow {
    const old = this.#videos.get(row.id);
    const merged: VideoRow = old ? mergeVideo(old, row) : { ...row, author: normalizeHandle(row.author) };
    this.#videos.set(row.id, merged);
    return merged;
  }

  getVideo(id: string): VideoRow | undefined {
    return this.#videos.get(id);
  }

  /** A creator whose posts were once listed stays so: a later profile read never makes them buyable again. */
  putCreator(row: CreatorRow): void {
    const key = creatorKey(row.platform ?? "tiktok", row.handle);
    const sampled = row.postsSampled === true || this.#creators.get(key)?.postsSampled === true;
    this.#creators.set(key, { ...row, handle: normalizeHandle(row.handle), ...(sampled ? { postsSampled: true } : {}) });
  }

  getCreator(handle: string, platform: Platform = "tiktok"): CreatorRow | undefined {
    return this.#creators.get(creatorKey(platform, handle));
  }

  putCountry(row: CountryRow): void {
    const handle = normalizeHandle(row.handle);
    const stored = { handle, country: row.country.toUpperCase() };
    this.#countries.set(creatorKey(row.platform ?? "tiktok", handle), row.platform ? { platform: row.platform, ...stored } : stored);
  }

  getCountry(handle: string, platform: Platform = "tiktok"): CountryRow | undefined {
    return this.#countries.get(creatorKey(platform, handle));
  }

  putTranscript(row: TranscriptRow): void {
    this.#transcripts.set(row.videoId, row);
  }

  getTranscript(videoId: string): TranscriptRow | undefined {
    return this.#transcripts.get(videoId);
  }

  putWatch(row: WatchRow): void {
    this.#watches.set(row.videoId, row);
  }

  getWatch(videoId: string): WatchRow | undefined {
    return this.#watches.get(videoId);
  }

  putComments(row: CommentsRow): void {
    this.#comments.set(row.videoId, row);
  }

  getComments(videoId: string): CommentsRow | undefined {
    return this.#comments.get(videoId);
  }

  videosBy(handle: string, platform: Platform = "tiktok"): VideoRow[] {
    const h = normalizeHandle(handle);
    return [...this.#videos.values()].filter((v) => v.author === h && (v.platform ?? "tiktok") === platform);
  }

  snapshot(): EvidenceSnapshot {
    return {
      videos: [...this.#videos.values()],
      creators: [...this.#creators.values()],
      countries: [...this.#countries.values()],
      transcripts: [...this.#transcripts.values()],
      watches: [...this.#watches.values()],
      comments: [...this.#comments.values()],
    };
  }

  /** Loads a saved run's evidence into this store; a row saved without `platform` (every run before Instagram) is read as TikTok's. */
  hydrate(snapshot: EvidenceSnapshot): void {
    snapshot.videos.forEach((v) => this.putVideo(v));
    snapshot.creators.forEach((c) => this.putCreator(c));
    (snapshot.countries ?? []).forEach((c) => this.putCountry(c));
    snapshot.transcripts.forEach((t) => this.putTranscript(t));
    snapshot.watches.forEach((w) => this.putWatch(w));
    (snapshot.comments ?? []).forEach((c) => this.putComments(c));
  }

  static fromSnapshot(snapshot: EvidenceSnapshot): MemoryEvidenceStore {
    const store = new MemoryEvidenceStore();
    store.hydrate(snapshot);
    return store;
  }
}

/**
 * A post once seen as a photo slideshow stays one: a later listing that does not say so (a profile's videos)
 * never turns it back into a video, and its link is rebuilt from the merged kind so the two always agree.
 */
function mergeVideo(old: VideoRow, next: VideoRow): VideoRow {
  const merged: VideoRow = { ...old };
  for (const key of Object.keys(next) as (keyof VideoRow)[]) {
    const value = next[key];
    if (value !== null && value !== "" && key !== "foundBy" && key !== "author") {
      Object.assign(merged, { [key]: value });
    }
  }
  merged.foundBy = [...new Set([...old.foundBy, ...next.foundBy])];
  if (old.kind === "photo" || next.kind === "photo") merged.kind = "photo";
  merged.url = videoUrl(merged.platform ?? "tiktok", merged.author, merged.id, merged.kind ?? "video");
  return merged;
}
