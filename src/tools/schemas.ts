import { ENDPOINTS, INSPECT_CREATOR_USD, INSPECT_INSTAGRAM_CREATOR_USD, type Endpoint } from "../endpoints.ts";
import type { ToolSpec } from "../llm.ts";
import { formatUsd as usd } from "../money.ts";
import { PLATFORMS, type Platform } from "../platform.ts";
import { CHECK_KINDS, CHECK_SOURCES } from "../finish/checks.ts";
import { DAYS, SORTS } from "./args.ts";

const price = (e: Endpoint): string => usd(ENDPOINTS[e].priceUsd);
const ACCOUNTS_USD = price("tiktok.search_users");

/** What each tool costs on each network, as its description states it. */
const COSTS: Record<Platform, { search: string; hashtag: string; creator: string; transcript: string; watch: string; comments: string }> = {
  tiktok: {
    search: price("tiktok.search_keyword"),
    hashtag: price("tiktok.hashtag_videos"),
    creator: usd(INSPECT_CREATOR_USD),
    transcript: price("tiktok.video_transcript"),
    watch: `${price("tiktok.video_download")} for a video, ${usd(0)} for a slideshow search_photos listed, else ${price("tiktok.photos")}`,
    comments: price("tiktok.video_comments"),
  },
  instagram: {
    search: price("instagram.reels_search"),
    hashtag: price("instagram.hashtag_top_posts"),
    creator: usd(INSPECT_INSTAGRAM_CREATOR_USD),
    transcript: price("instagram.media_transcript"),
    watch: `${usd(0)} for a reel a search or a creator's reels already listed, else ${price("instagram.post")}`,
    comments: price("instagram.post_comments"),
  },
};

const NAMES: Record<Platform, string> = { tiktok: "TikTok", instagram: "Instagram" };

function tool(name: string, description: string, properties: Record<string, unknown>, required: string[]): ToolSpec {
  return { type: "function", function: { name, description, parameters: { type: "object", properties, required } } };
}

const video = { type: "string", description: "A video id from an earlier result (TikTok digits, or reel:<shortcode> for an Instagram reel), or a TikTok video or photo URL or Instagram reel URL." };

const checkItems = {
  type: "object",
  properties: {
    kind: { type: "string", enum: [...CHECK_KINDS] },
    value: { type: ["number", "string"], description: "The number, or the two-letter country code, from the question or your assumption." },
    from: { type: "string", enum: [...CHECK_SOURCES], description: "question when the question states it; assumption when you chose it." },
  },
  required: ["kind", "value", "from"],
};

const checks = {
  type: "array",
  description:
    "Every requirement about follower count, proof video views, how recent the proof video is, or the country the creator is based in (proof_region: the code decides it from the account's home country when it finds one, and from the proof video's region otherwise), declared once for the whole answer; at most one per kind. The code applies each to every creator: one who misses a check from the question is left out and counted, one who misses an assumed check stays, marked. The code writes these thresholds in the answer for you.",
  items: checkItems,
};

/** Checks the model assumes, passed to a research tool; the question's own are applied without being passed (round 4, D1, D2, F1). */
const toolChecks = {
  type: "array",
  description: "Only limits you assume (the same kinds and values you will declare in finish), or the question's when the code says it could not read them. The question's own limits are applied for you. The code leaves out rows and creators that already miss a check, and buys no more about them.",
  items: checkItems,
};

const platform = {
  type: "string",
  enum: [...PLATFORMS],
  description: "The creator's network; left out, the proof video's (reel:<shortcode> is Instagram, digits TikTok).",
};

const criterion = {
  type: "object",
  properties: {
    criterion: { type: "string", description: "One requirement about content (topic, product named, format) taken from the question, in words, with no numbers." },
    state: { type: "string", enum: ["supported", "contradicted", "unknown"] },
    evidence_id: {
      type: "string",
      description:
        "Text that shows it: a video id (its caption; TikTok digits or reel:<shortcode>), @handle (this creator's bio; tt:@handle or ig:@handle names the network), t:<video id> (transcript, as t:reel:<shortcode>), w:<video id> (watched, as w:reel:<shortcode>) or c:<video id> (sampled comments, as c:reel:<shortcode>). Required unless unknown.",
    },
  },
  required: ["criterion", "state"],
};

export const FINISH_TOOL = tool(
  "finish",
  "End the research and give the answer. Write a number only as the results show it; a sentence with any other number is deleted. Content claims are re-read against the text they cite; a claim the text does not show becomes unknown.",
  {
    answer: { type: "string", description: "A short direct answer to the question: a one-paragraph summary above the sections that does not list the creators." },
    checks,
    creators: {
      type: "array",
      items: {
        type: "object",
        properties: {
          handle: { type: "string" },
          platform,
          proof_video_id: { type: "string", description: "A video by this creator that you saw and that proves the fit." },
          criteria: { type: "array", items: criterion },
        },
        required: ["handle", "proof_video_id", "criteria"],
      },
    },
    close: {
      type: "array",
      description:
        "Only when you have fewer good creators than the question asks for (or none, when it names no number): creators you already looked at who are on the question's topic but miss exactly one of its limits, and not by too much: at most twice an upper limit (most followers, posted within days) and at least half a lower one (fewest followers, views). The code checks the one miss and the topic, and shows them after the answer, apart from it. Never put a creator who fits here.",
      items: {
        type: "object",
        properties: {
          handle: { type: "string" },
          platform,
          proof_video_id: { type: "string", description: "A video by this creator that you saw, on the question's topic." },
          evidence_id: { type: "string", description: "The evidence id whose text shows the topic, as a criterion cites it: a video id (its caption), t:<video id>, w:<video id>, c:<video id> (sampled comments) or @handle. Left out, the proof video's caption." },
        },
        required: ["handle", "proof_video_id"],
      },
    },
    videos: {
      type: "array",
      items: { type: "object", properties: { video_id: { type: "string" }, note: { type: "string" } }, required: ["video_id"] },
    },
    patterns: {
      type: "array",
      description: "For questions about what works: each pattern cites at least two video ids.",
      items: {
        type: "object",
        properties: {
          name: { type: "string", description: "What to call the hook or format, in a few words." },
          pattern: { type: "string", description: "The hook or format every cited video shares, in one sentence. Never quote a line only one of them says." },
          video_ids: { type: "array", items: { type: "string" } },
        },
        required: ["name", "pattern", "video_ids"],
      },
    },
    sections: {
      type: "array",
      description:
        "The answer in reading order. First one 'best' section with the single best fit and why; then 'group' sections, each a set of creators that share a reason ('also good because ...'); a 'pattern' section's members are videos that show a pattern. Every creator you return belongs in exactly one best or group section.",
      items: {
        type: "object",
        properties: {
          kind: { type: "string", enum: ["best", "group", "pattern"] },
          heading: { type: "string", description: "A few words." },
          reason: { type: "string", description: "One or two sentences the cited evidence shows (what was seen, said, captioned or measured), creators only as @handle; no cause the evidence does not show." },
          members: { type: "array", items: { type: "string" }, description: "@handle of each creator (tt:@handle or ig:@handle when the same handle is on both networks), or the video ids for a pattern." },
        },
        required: ["kind", "heading", "reason", "members"],
      },
    },
    assumptions: { type: "array", items: { type: "string" } },
    limits_note: { type: "string", description: "What you could not check or find, in plain words." },
    follow_ups: {
      type: "array",
      description:
        "Two or three short, specific follow-up questions the user might ask next based on what you found (checking another network, reading comments on a standout post, digging into a brand or format you saw, or adjusting a limit). Keep each concise. Never include contact details, links, or handles you did not see.",
      items: { type: "string" },
    },
  },
  ["answer", "creators"],
);

/**
 * The research tools for the networks a question researches: with both, each tool that reads one network takes
 * `platform`; with one, the tools read only it. Account search is TikTok's only.
 */
export function researchTools(allowed: ReadonlySet<Platform>): ToolSpec[] {
  const on = PLATFORMS.filter((p) => allowed.has(p));
  const both = on.length > 1;
  const pick = both ? { platform: { type: "string", enum: on } } : {};
  const needs = both ? ["platform"] : [];
  const each = (cost: (p: Platform) => string): string => on.map((p) => (both ? `${cost(p)} on ${NAMES[p]}` : cost(p))).join(", ");
  const networks = on.map((p) => (p === "instagram" ? "Instagram reels" : "TikTok videos")).join(" or ");
  return [
    tool(
      "search_videos",
      `One page of ${networks} for a phrase. Search the words creators write or say, or an app or brand name. Asking the same search again on the same network returns its next page. Costs ${each((p) => COSTS[p].search)}. Rows that already miss a views, recency or region check are left out. Rows carry no follower counts: inspect_creator reads them.${allowed.has("tiktok") ? " sort applies to TikTok only." : ""}`,
      {
        ...pick,
        query: { type: "string" },
        ...(allowed.has("tiktok") ? { sort: { type: "string", enum: [...SORTS] } } : {}),
        days: { type: "integer", enum: [...DAYS], description: "Only videos posted in the last N days; 0 means any time." },
        checks: toolChecks,
      },
      [...needs, "query"],
    ),
    ...(allowed.has("tiktok")
      ? [
          tool(
            "search_accounts",
            `One page of TikTok accounts for a phrase, each with its follower count, number of videos, whether it is verified, its bio and a country hint. Asking the same search again returns its next page. Costs ${ACCOUNTS_USD}. The rows are hints for choosing whom to inspect, not evidence: a creator is listed only after inspect_creator and a video of theirs.`,
            { query: { type: "string" } },
            ["query"],
          ),
        ]
      : []),
    tool(
      "search_hashtag",
      `One page of the posts under a hashtag (${networks}): a brand's, a partner program's or a niche's tag. Asking for the same hashtag again on the same network returns its next page. Costs ${each((p) => COSTS[p].hashtag)}. Rows are left out and shown as search_videos' are.`,
      { ...pick, hashtag: { type: "string", description: "One hashtag, with or without #." }, checks: toolChecks },
      [...needs, "hashtag"],
    ),
    ...(allowed.has("tiktok")
      ? [
          tool(
            "search_photos",
            `One page of TikTok photo slideshows (swipeable image posts) for a phrase. inspect_video reads a slideshow's slides. Asking the same search again returns its next page. Costs ${price("tiktok.search_photos")}. Rows are left out and shown as search_videos' are.`,
            { query: { type: "string" }, checks: toolChecks },
            ["query"],
          ),
        ]
      : []),
    tool(
      "inspect_creator",
      `One creator: followers, bio, whether a public email exists, usual views (median of recent posts), best recent post, posting pace, share of posts with the paid label. Costs ${each((p) => COSTS[p].creator)}; a profile already read this run is not bought again. A creator outside a follower check is returned as ruled out and its posts are not bought.`,
      { ...pick, handle: { type: "string" }, checks: toolChecks },
      [...needs, "handle"],
    ),
    tool("read_transcript", `What is said in one video, or 'no captions'; a photo slideshow has none. Costs ${each((p) => COSTS[p].transcript)}.`, { video }, ["video"]),
    tool(
      "read_comments",
      `A sample of viewers' comments on one post, most liked first, cited as c:<video id>: what viewers ask and say, such as asking for the app's name. Costs ${each((p) => COSTS[p].comments)}.`,
      { video },
      ["video"],
    ),
    tool(
      "inspect_video",
      `A video model watches and listens to one video, or reads a photo slideshow's slides: observations and on-screen text, and separately a guess at why it worked. Costs about ${each((p) => COSTS[p].watch)}, plus the watch itself.`,
      { video },
      ["video"],
    ),
    FINISH_TOOL,
  ];
}

/** The research tools when both networks are researched. */
export const RESEARCH_TOOLS: ToolSpec[] = researchTools(new Set(PLATFORMS));
