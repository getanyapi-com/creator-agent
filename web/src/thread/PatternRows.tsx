import type { PatternView } from "@/data/types";
import { VideoStrip } from "@/thread/VideoStrip";

/** What a pattern without a label of its own says in place of one: what the code knows, never a placeholder title. */
export const UNLABELLED_PATTERN = "The answer grouped these videos; what they share could not be confirmed.";

/**
 * Each pattern the agent saw, as a row of the videos that show it. Two columns from 720px of the Patterns section's own width (its container; the md window less the page's side padding), so the rows follow the page when the watch sidebar narrows it.
 */
export function PatternRows({ patterns }: { patterns: PatternView[] }) {
  return (
    <ul className="space-y-6">
      {patterns.map((pattern, index) => (
        <li key={index} className="grid gap-3 @min-[720px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] @min-[720px]:gap-6">
          <p className={pattern.text === "" ? "text-body text-fg-muted" : "text-body"}>{pattern.text === "" ? UNLABELLED_PATTERN : pattern.text}</p>
          <VideoStrip videos={pattern.videos} heading="Patterns" reason={pattern.text === "" ? null : pattern.text} />
        </li>
      ))}
    </ul>
  );
}
