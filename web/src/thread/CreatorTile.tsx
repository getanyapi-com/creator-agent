"use client";

import type { ReactNode } from "react";
import { Images } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Cover } from "@/components/Cover";
import { PlatformMark } from "@/components/PlatformMark";
import { Reveal } from "@/components/Reveal";
import { criteriaSummary } from "@/components/criteriaSummary";
import { PlayGlyph } from "@/components/watch/PlayGlyph";
import { WatchCover } from "@/components/watch/WatchCover";
import type { CreatorView, SectionView } from "@/data/types";
import { captionText } from "@/lib/caption";
import { formatCount, formatCountry, formatFollowers, formatPostsPerWeek, formatRatio, formatShortDay } from "@/lib/format";
import type { RevealResult } from "@/lib/reveal";

interface Props {
  creator: CreatorView;
  section: SectionView;
  reveal: RevealResult | undefined;
  onReveal: () => void;
}

function Metric({ label, value, strong = false, extra }: { label: string; value: string; strong?: boolean; extra?: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className={`truncate font-mono text-fg tabular-nums ${strong ? "text-body font-semibold" : "text-small font-medium"}`}>{value}</p>
      <p className="flex min-w-0 items-center gap-1.5 text-small text-fg-muted">
        <span className="shrink-0">{label}</span>
        {extra}
      </p>
    </div>
  );
}

/** The proof cover with only the face, handle, network and breakout on it; the numbers live in the card body. */
function CardCover({ creator, watching, playsHere }: { creator: CreatorView; watching: boolean; playsHere: boolean }) {
  const proof = creator.proof;
  const slideshow = proof?.kind === "photo";
  return (
    <Cover
      src={proof?.thumbnailUrl}
      fallback={
        <>
          <PlatformMark platform={creator.platform} size={18} />
          <span className="line-clamp-4 text-small text-fg-muted">{proof === null ? "No proof video" : captionText(proof)}</span>
        </>
      }
    >
      {(onMedia) => (
        <>
          <span className={`absolute inset-x-0 top-0 flex items-center gap-2 p-2.5 ${onMedia ? "bg-linear-to-b from-scrim to-scrim-clear pb-6 text-media-fg" : ""}`}>
            <Avatar handle={creator.handle} src={creator.avatarUrl} size={26} />
            <span className="truncate text-small font-semibold">@{creator.handle}</span>
            <PlatformMark platform={creator.platform} size={12} className="ml-auto shrink-0 opacity-80" />
          </span>
          {/* A close creator's missed limit, on a solid chip so it reads over any frame of the video. */}
          {creator.missed !== undefined && (
            <span className="absolute inset-x-2.5 top-12 rounded-control bg-bg px-2 py-1 text-small leading-snug font-medium text-fg">{creator.missed}</span>
          )}
          {/* A slideshow opens on TikTok, so its cover has no play mark; a chip says what it is. */}
          {playsHere && !slideshow && <PlayGlyph />}
          <span className={`absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2.5 ${onMedia ? "bg-linear-to-t from-scrim to-scrim-clear pt-8 text-media-fg" : ""}`}>
            <span>
              {slideshow && (
                <span className={`inline-flex items-center gap-1 rounded-control px-1.5 py-0.5 text-mono font-medium ${onMedia ? "bg-media-chip" : "bg-accent-soft text-accent-text"}`}>
                  <Images size={11} aria-hidden />
                  Slideshow
                </span>
              )}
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
          {/* The card clips its corners, so the "now watching" ring is drawn inside the cover rather than around it. */}
          {watching && <span className="pointer-events-none absolute inset-0 ring-2 ring-accent ring-inset" />}
        </>
      )}
    </Cover>
  );
}

/** One creator as a card: the proof cover, which plays it in the watch sidebar, over a grid of their numbers, then the criteria met and the contact reveal. */
export function CreatorTile({ creator, section, reveal, onReveal }: Props) {
  const proof = creator.proof;
  const summary = criteriaSummary(creator.criteria);
  const posted = formatShortDay(proof?.postedUtc ?? null);
  const perWeek = formatPostsPerWeek(creator.postsPerWeek);
  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-card border bg-surface">
      {proof === null ? (
        <CardCover creator={creator} watching={false} playsHere={false} />
      ) : (
        <WatchCover
          video={proof}
          creator={creator}
          heading={section.heading}
          reason={section.reason}
          label={proof.kind === "photo" ? `View @${creator.handle}'s slideshow` : `Watch @${creator.handle}'s ${proof.platform === "instagram" ? "reel" : "video"}`}
          className="group block w-full text-left outline-offset-2 hover:opacity-90"
        >
          {({ watching, playsHere }) => <CardCover creator={creator} watching={watching} playsHere={playsHere} />}
        </WatchCover>
      )}
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 border-b p-3">
        <Metric label="Views" value={formatCount(proof?.views ?? null)} strong />
        <Metric
          label="Followers"
          value={formatFollowers(creator.followers)}
          strong
          extra={
            creator.homeCountry !== null && (
              <span className="truncate rounded-control bg-surface-2 px-1 text-mono text-fg-muted" title={formatCountry(creator.homeCountry)}>
                {formatCountry(creator.homeCountry)}
              </span>
            )
          }
        />
        <Metric label="Usual" value={formatCount(creator.usualViews)} />
        <Metric label={perWeek !== null ? "Posts/wk" : "Posted"} value={perWeek ?? posted ?? "unknown"} />
      </div>
      <div className="mt-auto flex flex-col gap-2 p-3 pt-2.5">
        <p className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-small">
          <span className="text-fg-muted">
            {summary.met}
            {summary.contradicted > 0 && <span className="text-contradicted"> · {summary.contradicted} contradicted</span>}
          </span>
          {perWeek !== null && posted !== null && <span className="text-fg-subtle">Posted {posted}</span>}
        </p>
        <Reveal handle={creator.handle} hasContact={creator.hasPublicContact} result={reveal} onReveal={onReveal} />
      </div>
    </article>
  );
}
