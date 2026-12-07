import type { ThreadView, VideoView } from "@/data/types";

/** A suggested follow-up: a short title for a pill, and the full question sent to Potato. */
export interface Icebreaker {
  label: string;
  prompt: string;
}

/** The pills the dock shows above the box. */
const LIMIT = 3;

const NO_CREATORS: Icebreaker[] = [
  { label: "Broaden the limits", prompt: "Broaden the limits slightly and search again" },
  { label: "Check Instagram Reels", prompt: "Check Instagram Reels for this topic instead" },
  { label: "Try related hooks", prompt: "Search with related creator phrases and hooks for this topic" },
  { label: "Check TikTok slideshows", prompt: "Check if TikTok photo slideshows are working for this topic" },
];

/** Every video the turn shows: its creators' proof videos and its patterns' videos. */
function turnVideos(latest: ThreadView): VideoView[] {
  const proofs = latest.creators.flatMap((c) => (c.proof === null ? [] : [c.proof]));
  return [...proofs, ...latest.patterns.flatMap((p) => p.videos)];
}

/**
 * Up to three follow-ups that build on what the latest finished turn found: the agent's own suggestions when it
 * wrote some, else ones the code builds from the turn (a turn saved before, or one the agent did not finish).
 */
export function buildIcebreakers(latest: ThreadView): Icebreaker[] {
  if (latest.followUps.length > 0) return latest.followUps.slice(0, LIMIT).map((q) => ({ label: q, prompt: q }));
  const videos = turnVideos(latest);
  const platforms = new Set([...latest.creators.map((c) => c.platform), ...videos.map((v) => v.platform)]);
  const tiktok = platforms.has("tiktok");
  const instagram = platforms.has("instagram");
  const top = latest.creators[0];
  const out: Icebreaker[] = [];

  if (latest.close !== null && latest.close.creators.length > 0) {
    out.push({ label: "Include close matches", prompt: "Expand the limits slightly to include the close matches" });
  }
  if (tiktok && !instagram) out.push({ label: "Check Instagram Reels", prompt: "Check Instagram Reels for creators doing the same thing" });
  if (instagram && !tiktok) out.push({ label: "Check TikTok too", prompt: "Check TikTok for creators doing the same thing" });
  if (top !== undefined) {
    out.push({ label: `Read @${top.handle}'s comments`, prompt: `Read comments on @${top.handle}'s video to see what viewers are asking` });
    out.push({ label: `Find 5 more like @${top.handle}`, prompt: `Find 5 more creators like @${top.handle}` });
  }
  if (latest.creators.some((c) => !c.hasPublicContact)) {
    out.push({ label: "Only with public contact", prompt: "Find more creators like these who have a public email or contact link" });
  }
  if (tiktok && !videos.some((v) => v.kind === "photo")) {
    out.push({ label: "Check TikTok slideshows", prompt: "Check if TikTok photo slideshows are working in this niche" });
  }
  if (latest.creators.length === 0) out.push(...NO_CREATORS);

  const seen = new Set<string>();
  return out.filter((i) => !seen.has(i.label) && seen.add(i.label)).slice(0, LIMIT);
}
