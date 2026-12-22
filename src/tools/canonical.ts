import type { ToolCall, ToolSpec } from "../llm.ts";
import { cleanUserText } from "../modelText.ts";
import { INSTAGRAM_SHORTCODE, instagramShortcode } from "../platform.ts";

/**
 * Tool calls from the model reduced to what the tools declare (round 4, A3): a call to an undeclared
 * tool is dropped, an id outside the id pattern is replaced, and the arguments are parsed into the
 * declared fields. Undeclared keys and nested values are discarded, numbers are kept only where a
 * number is declared, and every string left is cleaned of contact details, except an identifier in a field
 * that holds one and that keeps its form. Only this form is recorded, replayed to the model or run.
 */

/** Ids the marketplace's models write: letters, digits, underscores and hyphens. */
const CALL_ID = /^[A-Za-z0-9_-]+$/;
/** A TikTok or Instagram handle in a declared `handle` field is an identifier the tools validate, not free text. */
const HANDLE_FIELD = /^@?[A-Za-z0-9._]{1,30}$/;
const NUMERIC = /^\s*\d+(?:\.\d+)?\s*$/;
const TIKTOK_VIDEO_URL = /^https:\/\/(?:www\.|m\.)?tiktok\.com\/@[A-Za-z0-9._]{2,24}\/(?:video|photo)\/\d{1,30}$/;
const INSTAGRAM_REEL_URL = /^https:\/\/(?:www\.)?instagram\.com\/(?:reel|reels|p)\/([^/]+)\/?$/;
/** Fields that say what a tool looks for: a brand's web address or an account in them is the search, not a contact detail. */
const LOOKED_FOR = new Set(["video", "query"]);
/** Fields that hold one video id each; `evidence_id` may also name a transcript, a watch or sampled comments (`t:`, `w:`, `c:`). */
const VIDEO_ID_FIELDS = new Set(["proof_video_id", "video_id", "video_ids"]);
/** A creator named with its network ("ig:@ann", "tt:@ann"), which the cleaner would read as a messenger handle. */
const NETWORK_HANDLE = /^(?:tt|ig):@[A-Za-z0-9._]{1,30}$/i;

/** A TikTok video id (digits) or an Instagram reel id ("reel:<shortcode>"). */
function isVideoId(v: string): boolean {
  return /^\d{1,30}$/.test(v) || instagramShortcode(v) !== null;
}

/**
 * Whether a string is an identifier its field holds, kept as written: the cleaner would read a reel id
 * ("t:reel:DX-1234567") or a dotted handle as a contact detail. A handle the evidence cites ("@ann") is not
 * kept here: it is cleaned with the run's own handles set aside, as any text.
 */
function isIdentifier(key: string, v: string): boolean {
  if (key === "handle") return HANDLE_FIELD.test(v);
  if (key === "platform") return v === "tiktok" || v === "instagram";
  if (VIDEO_ID_FIELDS.has(key)) return isVideoId(v);
  if (key === "members") return isVideoId(v) || NETWORK_HANDLE.test(v);
  if (key === "evidence_id") return isVideoId(v.replace(/^[twc]:/, "")) || NETWORK_HANDLE.test(v);
  if (key !== "video") return false;
  const reel = INSTAGRAM_REEL_URL.exec(v);
  return isVideoId(v) || TIKTOK_VIDEO_URL.test(v) || (reel?.[1] !== undefined && INSTAGRAM_SHORTCODE.test(reel[1]));
}

type Schema = Record<string, unknown>;

export interface Canonical {
  calls: ToolCall[];
  /** How many contact details were removed from each kept call's arguments, by call id; a finish's close nominations and follow-up suggestions are not counted. */
  removedIn: Map<string, number>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function types(schema: Schema): string[] {
  const t = schema.type;
  return Array.isArray(t) ? t.map(String) : typeof t === "string" ? [t] : [];
}

/** One value parsed against its declared schema; undefined when it has no place there. */
function parse(schema: Schema, value: unknown, key: string, removed: { n: number }, handles: ReadonlySet<string>): unknown {
  const allowed = types(schema);
  if (allowed.includes("object") && isPlainObject(value)) {
    const props = isPlainObject(schema.properties) ? schema.properties : {};
    const out: Record<string, unknown> = {};
    for (const [k, sub] of Object.entries(props)) {
      const v = isPlainObject(sub) && k in value ? parse(sub, value[k], k, removed, handles) : undefined;
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (allowed.includes("array") && Array.isArray(value)) {
    const items = isPlainObject(schema.items) ? schema.items : {};
    // A close nomination's removals do not count against its finish: cleaned, it cites no evidence and is refused on its own.
    // Nor do a follow-up suggestion's: cleaned, it holds "[removed]" and validation drops it.
    const counted = key === "close" || key === "follow_ups" ? { n: 0 } : removed;
    return value.map((v) => parse(items, v, key, counted, handles)).filter((v) => v !== undefined);
  }
  const numeric = allowed.includes("number") || allowed.includes("integer");
  if (numeric && typeof value === "number" && Number.isFinite(value)) return value;
  if (allowed.includes("string") && typeof value === "string") {
    if (isIdentifier(key, value.trim())) return value.trim();
    const cleaned = cleanUserText(value, handles, { keepAsked: LOOKED_FOR.has(key) });
    removed.n += cleaned.removed;
    return cleaned.value;
  }
  if (numeric && typeof value === "string" && NUMERIC.test(value)) return Number(value);
  return undefined;
}

/** The declared tools' calls only, each with a safe id and its arguments in declared form; what the run may name (`handles`) stays. */
export function canonicalCalls(calls: ToolCall[], tools: ToolSpec[], handles: ReadonlySet<string> = new Set()): Canonical {
  const declared = new Map(tools.map((t) => [t.function.name, t.function.parameters]));
  const removedIn = new Map<string, number>();
  const kept: ToolCall[] = [];
  const ids = new Set<string>();
  calls.forEach((call, i) => {
    const schema = declared.get(call.function.name);
    if (!schema) return;
    const id = CALL_ID.test(call.id) && !ids.has(call.id) ? call.id : `call_${i}`;
    ids.add(id);
    let raw: unknown;
    try {
      raw = JSON.parse(call.function.arguments || "{}");
    } catch {
      raw = {};
    }
    const removed = { n: 0 };
    const args = parse({ ...schema, type: "object" }, isPlainObject(raw) ? raw : {}, "", removed, handles);
    removedIn.set(id, removed.n);
    kept.push({ id, type: "function", function: { name: call.function.name, arguments: JSON.stringify(args) } });
  });
  return { calls: kept, removedIn };
}
