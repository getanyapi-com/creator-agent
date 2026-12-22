import type { Answer, AnswerClose, AnswerCreator, AnswerVideo, DroppedClaim, NotFoundCreator, Tier } from "../answer.ts";
import type { ContactStore } from "../contactStore.ts";
import type { EvidenceStore, VideoRow } from "../evidence.ts";
import { breakoutRatio, creatorFigures, daysAgo } from "../metrics.ts";
import { creatorKey, profileUrl } from "../platform.ts";
import { countrySentences } from "./countryNote.ts";
import { criteriaLine } from "./criteriaLine.ts";
import type { FinishArgs, FinishCreator } from "./parse.ts";
import { settleSections } from "./sections.ts";

export interface RenderInput {
  question: string;
  tier: Tier;
  args: FinishArgs;
  store: EvidenceStore;
  contacts: ContactStore;
  nowSec: number;
  budgetNote: string | null;
  notFound: NotFoundCreator[];
  finishedBy: Answer["finishedBy"];
  dropped: DroppedClaim[];
  /** Whether a search in this run left out a row for its region, so a creator based in the asked country may be missing. */
  regionLeftOut: boolean;
}

export function answerVideo(v: VideoRow, nowSec: number, note: string | null): AnswerVideo {
  return {
    id: v.id,
    platform: v.platform ?? "tiktok",
    ...(v.kind ? { kind: v.kind } : {}),
    url: v.url,
    creator: v.author,
    views: v.views,
    likes: v.likes,
    postedUtc: v.createdUtc,
    daysAgo: daysAgo(v.createdUtc, nowSec),
    videoRegion: v.region,
    paidLabel: v.paidLabel,
    note,
    ...(v.image ? { image: v.image } : {}),
  };
}

function answerCreator(input: RenderInput, c: FinishCreator, proof: VideoRow): AnswerCreator {
  const creator = input.store.getCreator(c.handle, c.platform);
  const f = creator ? creatorFigures(input.store, creator) : null;
  return {
    handle: c.handle,
    platform: c.platform,
    profileUrl: profileUrl(c.platform, c.handle),
    ...(creator?.avatarUrl ? { avatarUrl: creator.avatarUrl } : {}),
    followers: f?.followers ?? null,
    homeCountry: input.store.getCountry(c.handle, c.platform)?.country ?? null,
    usualViews: f?.usualViews ?? null,
    postsSampled: f?.postsSampled ?? 0,
    bestRecentVideoId: f?.best?.id ?? null,
    bestRecentViews: f?.best?.views ?? null,
    proofVsUsualRatio: breakoutRatio(proof.views, f?.usualViews ?? null),
    postsPerWeek: f?.postsPerWeek ?? null,
    paidLabelShare: f?.paidShare ?? null,
    hasPublicEmail: input.contacts.hasEmail(c.handle, c.platform),
    proofVideo: answerVideo(proof, input.nowSec, null),
    criteria: c.criteria.map((k) => ({ criterion: k.criterion, state: k.state, evidenceId: k.evidence_id, check: k.check })),
  };
}

/** Builds the answer from validated claims; the figures come from evidence, never from the model. */
export function renderAnswer(input: RenderInput): Answer {
  const { args, store, nowSec } = input;
  const creators: AnswerCreator[] = [];
  for (const c of args.creators) {
    const proof = store.getVideo(c.proof_video_id);
    if (proof) creators.push(answerCreator(input, c, proof));
  }
  const close: AnswerClose[] = args.close.flatMap((c) => {
    const proof = store.getVideo(c.proof_video_id);
    return proof ? [{ ...answerCreator(input, c, proof), missed: c.missed }] : [];
  });
  const videos: AnswerVideo[] = [];
  for (const v of args.videos) {
    const row = store.getVideo(v.video_id);
    if (row) videos.push(answerVideo(row, nowSec, v.note || null));
  }
  const patterns = args.patterns.map((p) => ({ pattern: p.pattern, videoIds: p.video_ids.filter((id) => store.getVideo(id)) }));
  const country = countrySentences(args, store, input.regionLeftOut);
  const shownVideoIds = new Set([...patterns.flatMap((p) => p.videoIds), ...videos.map((v) => v.id), ...creators.map((c) => c.proofVideo.id)]);
  return {
    question: input.question,
    tier: input.tier.kind,
    directAnswer: args.answer,
    checks: args.checks,
    criteriaLine: criteriaLine(args.checks, args.excluded, args.checksReadBy),
    excluded: args.excluded,
    creators,
    close,
    videos,
    patterns,
    sections: settleSections(args.sections, {
      creators: creators.map((c) => creatorKey(c.platform ?? "tiktok", c.handle)),
      videoIds: shownVideoIds,
      ...(args.bestFit !== undefined ? { bestFit: args.bestFit } : {}),
    }),
    assumptions: args.assumptions,
    limitsNote: [args.limits_note, ...country].filter((t) => t.trim()).join(" "),
    notFound: [...new Set(input.notFound.map((c) => c.handle))],
    notFoundByPlatform: input.notFound,
    budgetNote: input.budgetNote,
    finishedBy: input.finishedBy,
    droppedClaims: input.dropped,
    sentenceLabels: { ...args.labels, ...Object.fromEntries(country.map((t) => [t, "limit" as const])) },
    codeSentences: args.codeSentences,
    followUps: args.followUps,
  };
}
