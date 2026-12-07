"use client";

import { Images } from "lucide-react";
import { PlatformMark } from "@/components/PlatformMark";
import { PlayGlyph } from "@/components/watch/PlayGlyph";
import { WatchCover } from "@/components/watch/WatchCover";
import type { CreatorView, SectionView } from "@/data/types";
import { formatCount, formatCountry, formatFollowers, formatRatio } from "@/lib/format";
import type { RevealResult } from "@/lib/reveal";
import { Avatar } from "@/components/Avatar";
import { Cover } from "@/components/Cover";
import { criteriaSummary } from "@/components/criteriaSummary";
import { Reveal } from "@/components/Reveal";
import { captionText } from "@/lib/caption";

interface Props {
  creator: CreatorView;
  section: SectionView;
  reveal: RevealResult | undefined;
  onReveal: () => void;
}

const RING = "ring-2 ring-accent ring-offset-2 ring-offset-bg";

/** One creator as their network shows a video: the proof cover with face, handle and network mark on it, the numbers beneath. The cover plays it in the watch sidebar. */
export function CreatorTile({ creator, section, reveal, onReveal }: Props) {
  const proof = creator.proof;
  const slideshow = proof?.kind === "photo";
  const summary = criteriaSummary(creator.criteria);
  const followers = creator.followers === null ? "Followers unknown" : `${formatFollowers(creator.followers)} followers`;
  const sizeLine = creator.homeCountry === null ? followers : `${followers} · ${formatCountry(creator.homeCountry)}`;
  const cover = (watching: boolean, playsHere: boolean) => (
    <Cover
      src={proof?.thumbnailUrl}
      className={`rounded-card transition-motion ${watching ? RING : ""}`}
      fallback={
        <>
          <PlatformMark platform={creator.platform} size={18} />
          <span className="line-clamp-4 text-small text-fg-muted">{proof === null ? "No proof video" : captionText(proof)}</span>
        </>
      }
    >
      {(onMedia) => (
        <>
          <span
            className={`absolute inset-x-0 top-0 flex items-center gap-2 p-2.5 ${onMedia ? "bg-linear-to-b from-scrim to-scrim-clear pb-6 text-media-fg" : ""}`}
          >
            <Avatar handle={creator.handle} src={creator.avatarUrl} size={28} />
            <span className="truncate text-small font-semibold">@{creator.handle}</span>
            <PlatformMark platform={creator.platform} size={12} className="ml-auto shrink-0 opacity-80" />
          </span>
          {/* A close creator's missed limit, on a solid chip so it reads over any frame of the video. */}
          {creator.missed !== undefined && (
            <span className="absolute inset-x-2.5 top-12 rounded-control bg-bg px-2 py-1 text-small leading-snug font-medium text-fg">{creator.missed}</span>
          )}
          {/* A slideshow opens on TikTok, so its cover has no play mark; a chip by its views says what it is. */}
          {playsHere && !slideshow && <PlayGlyph />}
          <span
            className={`absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2.5 ${onMedia ? "bg-linear-to-t from-scrim to-scrim-clear pt-8 text-media-fg" : ""}`}
          >
            <span className="leading-tight">
              {slideshow && (
                <span className={`mb-1 inline-flex items-center gap-1 rounded-control px-1.5 py-0.5 text-mono font-medium ${onMedia ? "bg-media-chip" : "bg-accent-soft text-accent-text"}`}>
                  <Images size={11} aria-hidden />
                  Slideshow
                </span>
              )}
              <span className="block text-h3 font-semibold">{formatCount(proof?.views ?? null)}</span>
              <span className={`text-small ${onMedia ? "text-media-fg-muted" : "text-fg-muted"}`}>views</span>
            </span>
            {creator.proofVsUsualRatio !== null && (
              <span
                title={`${formatRatio(creator.proofVsUsualRatio)} their usual views`}
                className={`rounded-control px-1.5 py-0.5 font-mono text-mono font-medium ${onMedia ? "bg-media-chip" : "bg-accent-soft text-accent-text"}`}
              >
                {formatRatio(creator.proofVsUsualRatio)} usual
              </span>
            )}
          </span>
        </>
      )}
    </Cover>
  );
  return (
    <div className="flex min-w-0 flex-col">
      {proof === null ? (
        cover(false, false)
      ) : (
        <WatchCover
          video={proof}
          creator={creator}
          heading={section.heading}
          reason={section.reason}
          label={slideshow ? `View @${creator.handle}'s slideshow` : `Watch @${creator.handle}'s ${proof.platform === "instagram" ? "reel" : "video"}`}
          className="group block text-left outline-offset-2 hover:opacity-90"
        >
          {({ watching, playsHere }) => cover(watching, playsHere)}
        </WatchCover>
      )}
      <div className="mt-2 space-y-1 px-0.5 text-small">
        {/* Followers and country share one line that never wraps, so no line starts with the dot (a long country is cut, whole on hover); usual views sit on their own line. */}
        <div className="text-fg-muted">
          <p className="truncate" title={sizeLine}>
            {sizeLine}
          </p>
          {creator.usualViews !== null && <p className="truncate">usually {formatCount(creator.usualViews)} views</p>}
        </div>
        <p>
          {summary.met}
          {summary.contradicted > 0 && <span className="text-contradicted"> · {summary.contradicted} contradicted</span>}
        </p>
        <div className="pt-1">
          <Reveal handle={creator.handle} hasContact={creator.hasPublicContact} result={reveal} onReveal={onReveal} />
        </div>
      </div>
    </div>
  );
}
