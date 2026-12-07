"use client";

import { useWatchReveals } from "@/components/watch/WatchContext";
import { creatorKey } from "@/data/platform";
import type { SectionView } from "@/data/types";
import { CreatorTile } from "@/thread/CreatorTile";

/**
 * A section's creators as cards. The wider columns follow the section's width (Section is the container),
 * not the window's, so the wall reflows when the watch sidebar moves the page over, and each card stays
 * wide enough for its two columns of numbers.
 */
export function Wall({ section }: { section: SectionView }) {
  const { reveals, reveal } = useWatchReveals();
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 @min-[680px]:grid-cols-3 @min-[960px]:grid-cols-4">
      {section.creators.map((creator) => {
        const key = creatorKey(creator.platform, creator.handle);
        return <CreatorTile key={key} creator={creator} section={section} reveal={reveals[key]} onReveal={() => reveal(creator)} />;
      })}
    </div>
  );
}
