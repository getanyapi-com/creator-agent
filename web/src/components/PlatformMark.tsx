import type { Platform } from "@/data/platform";
import { InstagramMark } from "./InstagramMark";
import { TikTokMark } from "./TikTokMark";

/** The mark of the network a creator or video is on. */
export function PlatformMark({ platform, size, className }: { platform: Platform; size?: number; className?: string }) {
  return platform === "instagram" ? <InstagramMark size={size} className={className} /> : <TikTokMark size={size} className={className} />;
}
