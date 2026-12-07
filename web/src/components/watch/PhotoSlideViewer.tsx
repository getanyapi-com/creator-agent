import { Images } from "lucide-react";
import { TikTokMark } from "@/components/TikTokMark";
import type { VideoView } from "@/data/types";

interface Props {
  video: VideoView;
  title: string;
  /** The viewer's box, in pixels. */
  width: number;
  height: number;
}

/**
 * A TikTok photo slideshow in the player's box. TikTok's embedded player plays videos only, so the box shows the
 * slideshow's cover whole (its on-screen text is never cut off) and links to the slideshow on TikTok.
 */
export function PhotoSlideViewer({ video, title, width, height }: Props) {
  return (
    <div data-watch-player data-kind="photo" className="relative shrink-0 overflow-hidden rounded-card bg-media-stage text-media-fg" style={{ width, height }}>
      {video.thumbnailUrl !== undefined ? (
        // eslint-disable-next-line @next/next/no-img-element -- a saved cover served by the app, sized by its box
        <img src={video.thumbnailUrl} alt={title} className="size-full object-contain" />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center text-small">
          <TikTokMark size={28} />
          <p>TikTok photo slideshow</p>
        </div>
      )}
      <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-control bg-media-chip px-2 py-0.5 text-small font-medium">
        <Images size={12} aria-hidden />
        Slideshow
      </span>
      <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 bg-linear-to-t from-scrim to-scrim-clear px-4 pt-10 pb-4 text-center text-small">
        <p>TikTok slideshows open on TikTok.</p>
        <a href={video.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-control bg-media-chip px-3 py-1.5 font-medium hover:underline">
          <TikTokMark size={12} />
          View slideshow on TikTok
        </a>
      </div>
    </div>
  );
}
