import { Images } from "lucide-react";
import { PlayGlyph } from "@/components/watch/PlayGlyph";
import { WatchCover } from "@/components/watch/WatchCover";
import type { VideoView } from "@/data/types";
import { formatCount } from "@/lib/format";
import { Cover } from "@/components/Cover";
import { PlatformMark } from "@/components/PlatformMark";
import { platformName } from "@/data/platform";

interface Props {
  videos: VideoView[];
  /** The section the row is in, shown with a video in the watch sidebar. */
  heading: string;
  reason: string | null;
}

/** What a cover says to a screen reader: a slideshow is viewed (it opens on TikTok), a reel or video watched. */
function coverLabel(video: VideoView): string {
  if (video.kind === "photo") return video.creator === "" ? "View this slideshow" : `View @${video.creator}'s slideshow`;
  const noun = video.platform === "instagram" ? "reel" : "video";
  return video.creator === "" ? `Watch this ${noun}` : `Watch @${video.creator}'s ${noun}`;
}

/**
 * Videos as a row of small covers that scrolls sideways, each with its network's mark. Each plays in the watch
 * sidebar, or links to the video on its network on a page without one.
 */
export function VideoStrip({ videos, heading, reason }: Props) {
  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0">
      {videos.map((video) => (
        <WatchCover
          key={video.id}
          video={video}
          heading={heading}
          reason={reason}
          label={coverLabel(video)}
          className="group block w-24 shrink-0 text-left hover:opacity-90"
        >
          {({ watching, playsHere }) => (
            <Cover src={video.thumbnailUrl} // Marked inside its edge: the row scrolls sideways, so a ring outside the cover would be clipped.
              className={`rounded-control ${watching ? "outline-2 -outline-offset-2 outline-accent" : ""}`}
              fallback={<PlatformMark platform={video.platform} size={18} />}>
              {(onMedia) => (
                <>
                  {playsHere && video.kind !== "photo" && <PlayGlyph size={28} />}
                  {video.kind === "photo" && (
                    <span className={`absolute top-1.5 left-1.5 inline-flex items-center gap-0.5 rounded-control px-1 text-mono leading-tight font-medium ${onMedia ? "bg-media-chip text-media-fg" : "bg-accent-soft text-accent-text"}`}>
                      <Images size={10} aria-hidden />
                      Slideshow
                    </span>
                  )}
                  {onMedia && <PlatformMark platform={video.platform} size={11} className="absolute top-1.5 right-1.5 text-media-fg opacity-80" />}
                  <span
                    className={`absolute inset-x-0 bottom-0 p-1.5 text-mono leading-tight ${onMedia ? "bg-linear-to-t from-scrim to-scrim-clear pt-5 text-media-fg" : ""}`}
                  >
                    {video.creator !== "" && <span className="block truncate font-medium">@{video.creator}</span>}
                    {/* A video named by id only has no maker or views to show. */}
                    <span className={`block truncate font-mono ${onMedia ? "" : "text-fg-muted"}`}>{video.views === null ? `On ${platformName(video.platform)}` : `${formatCount(video.views)} views`}</span>
                  </span>
                </>
              )}
            </Cover>
          )}
        </WatchCover>
      ))}
    </div>
  );
}
