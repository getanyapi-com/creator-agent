import type { SectionView } from "@/data/types";
import { plural } from "@/lib/format";
import { UNLABELLED_PATTERN } from "@/thread/PatternRows";
import { VideoStrip } from "@/thread/VideoStrip";
import { Wall } from "@/thread/Wall";

/**
 * One section of the answer: its heading and reason, then its creators as a wall, or a pattern's videos as a row. A pattern
 * section without a heading of its own reads as an untitled pattern row does, in muted words, never under a placeholder title.
 */
export function Section({ section }: { section: SectionView }) {
  const creators = section.creators.length > 0;
  const untitled = section.heading === "";
  const heading = untitled ? UNLABELLED_PATTERN : section.heading;
  return (
    <section aria-label={heading} className="@container mt-12">
      <h2 className={untitled ? "text-body text-fg-muted" : "text-h3 font-semibold"}>
        {heading}
        <span className="ml-2 text-small font-normal text-fg-muted">{creators ? plural(section.creators.length, "creator") : plural(section.videos.length, "video")}</span>
      </h2>
      {section.reason !== null && <p className="mt-1.5 max-w-3xl">{section.reason}</p>}
      <div className="mt-4">{creators ? <Wall section={section} /> : <VideoStrip videos={section.videos} heading={heading} reason={section.reason} />}</div>
    </section>
  );
}
