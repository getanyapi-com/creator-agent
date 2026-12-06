import type { VideoView } from "@/data/types";
import { platformName } from "@/data/platform";

/** A video's caption as a tile or panel shows it; when the contact check left it out, it says the post on its network has it. */
export function captionText(video: VideoView): string {
  return video.caption ?? (video.captionOnPlatform ? `Caption on ${platformName(video.platform)}` : "No caption");
}
