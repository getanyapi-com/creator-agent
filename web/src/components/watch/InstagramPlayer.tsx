import { InstagramMark } from "@/components/InstagramMark";
import type { VideoView } from "@/data/types";
import { instagramShortcode } from "@/data/platform";

interface Props {
  video: VideoView;
  title: string;
  /** The player's box, in pixels. */
  width: number;
  height: number;
}

/**
 * Instagram's embedded player for one reel. Instagram's embed sends no readiness or sound messages to the page, so
 * nothing here waits for it or guesses whether it is muted; the link under the video always opens the reel on
 * Instagram. A reel without a shortcode to embed gets that link in the box instead.
 */
export function InstagramPlayer({ video, title, width, height }: Props) {
  const shortcode = instagramShortcode(video.id);
  return (
    <div data-watch-player data-platform="instagram" className="relative shrink-0 overflow-hidden rounded-card bg-media-stage text-media-fg" style={{ width, height }}>
      {shortcode !== null ? (
        <iframe
          src={`https://www.instagram.com/reel/${shortcode}/embed/`}
          title={title}
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          allow="autoplay; encrypted-media"
          className="absolute inset-0 size-full border-0"
        />
      ) : (
        <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-small">
          <InstagramMark size={28} />
          <a href={video.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-control bg-media-chip px-3 py-1.5 font-medium hover:underline">
            Watch on Instagram
          </a>
        </div>
      )}
    </div>
  );
}
