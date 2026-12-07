import { PlatformMark } from "@/components/PlatformMark";
import { platformName, type Platform } from "@/data/platform";
import type { EvidenceView } from "@/data/types";

/** The network a page the core linked is on; the core builds these links itself (`src/display/links.ts`). */
function linkPlatform(url: string): Platform {
  const host = URL.parse(url)?.hostname ?? "";
  return host === "instagram.com" || host.endsWith(".instagram.com") ? "instagram" : "tiktok";
}

function SourceLink({ url, platform, children }: { url: string; platform: Platform; children: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-medium text-accent-text hover:underline">
      <PlatformMark platform={platform} size={12} />
      {children}
    </a>
  );
}

/** What each kind of evidence is, and where its link goes. */
const KINDS: Record<EvidenceView["kind"], { title: string; link: (network: string) => string }> = {
  video: { title: "From the video", link: (network) => `Watch on ${network}` },
  creator: { title: "From the creator's profile", link: (network) => `Open profile on ${network}` },
  transcript: { title: "What is said in the video", link: (network) => `Watch on ${network}` },
  watch: { title: "What the video shows", link: (network) => `Watch on ${network}` },
  comments: { title: "From sampled comments", link: (network) => `Watch on ${network}` },
};

/** A TikTok photo slideshow's page; the core links one as /photo/<id> (`src/platform.ts`). */
const PHOTO_PAGE = /\/photo\/\d+/;

/** What a slideshow's evidence is called where a video's would say "video". */
const SLIDESHOW_TITLES: Partial<Record<EvidenceView["kind"], string>> = { video: "From the slideshow", watch: "What the slideshow shows" };

function Body({ evidence }: { evidence: EvidenceView }) {
  const kind = KINDS[evidence.kind];
  const platform = linkPlatform(evidence.url);
  const slideshow = PHOTO_PAGE.test(evidence.url);
  const title = (slideshow ? SLIDESHOW_TITLES[evidence.kind] : undefined) ?? kind.title;
  const link = slideshow && evidence.kind !== "creator" ? "View slideshow on TikTok" : kind.link(platformName(platform));
  return (
    <>
      <p className="font-medium">{title}</p>
      {evidence.excerpt !== null && <p className="max-h-40 overflow-y-auto break-words text-fg-muted">{evidence.excerpt}</p>}
      <SourceLink url={evidence.url} platform={platform}>
        {link}
      </SourceLink>
    </>
  );
}

/** The evidence one criterion points at: what it is, a short excerpt when there is one, and the page on its network. */
export function Evidence({ evidence, id }: { evidence: EvidenceView | null; id: string | null }) {
  return (
    <div className="space-y-1.5 rounded-control border bg-bg p-3 text-small">
      {evidence === null ? (
        <p className="text-fg-muted">{id === null ? "No evidence was cited for this." : "The cited evidence is not shown here."}</p>
      ) : (
        <Body evidence={evidence} />
      )}
    </div>
  );
}
