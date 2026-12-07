import type { DroppedClaim } from "../answer.ts";
import { CONTACT_PLACEHOLDER } from "../contacts.ts";
import { cleanUserText } from "../modelText.ts";
import type { EvidenceStore } from "../evidence.ts";
import { creatorKey, type Platform } from "../platform.ts";
import { applyChecks, type Removed } from "./applyChecks.ts";
import { basedIn, checkLabel, countryInText } from "./checks.ts";
import { admitClose, closeShown, type FinishClose } from "./close.ts";
import { evidenceText } from "./evidenceText.ts";
import { creatorRef, resolveEvidence } from "./evidenceRef.ts";
import type { FinishArgs, FinishCreator, FinishCriterion } from "./parse.ts";
import { memberKey } from "./sections.ts";
import { keepSupportedSentences, splitSentences, textProblems, type TextRules } from "./textClaims.ts";

/** The start of every failure about a figure, so checks can tell those apart. */
export const FIGURES_FAILURE = "figures";

/** What the run knows besides evidence: its clock, the handles it looked for and did not find, and how many creators the question asked for. */
export interface RunFacts {
  nowSec: number;
  notFound: string[];
  wanted: number | null;
  /** Creators (`creatorKey`) whose profile the code looked up for a finish; absent offline, where nothing is looked up. */
  lookedUp?: ReadonlySet<string>;
}

export interface Validation {
  failures: DroppedClaim[];
  /** Close nominations the code did not admit, with why; never a reason to send the finish back. */
  notes: DroppedClaim[];
  /** The same finish with every failed claim removed and every checked criterion decided by the code. */
  kept: FinishArgs;
}

type Fail = (claim: string, reason: string) => false;

/** Checks each claim in a finish against the evidence store; claims that fail are listed and removed. */
export function validateFinish(store: EvidenceStore, args: FinishArgs, run: RunFacts): Validation {
  const failures: DroppedClaim[] = [];
  const fail: Fail = (claim, reason) => {
    failures.push({ claim, reason });
    return false;
  };
  args.checkProblems.forEach((p) => fail("checks", p));
  unlistedSectionMembers(args, fail);
  const seen = new Set<string>();
  const creators = args.creators
    .filter((c) => checkCreator(store, c, seen, fail))
    .map((c) => ({ ...c, criteria: c.criteria.flatMap((k) => criterionOrNothing(store, c, k, fail)) }));
  const videos = args.videos.filter(
    (v) => store.getVideo(v.video_id) !== undefined || fail(`video ${v.video_id}`, "this video id is not in the evidence"),
  );
  const patterns = args.patterns.filter((p) => {
    const known = new Set(p.video_ids.filter((id) => store.getVideo(id)));
    return known.size >= 2 || fail(`pattern "${p.pattern}"`, "a pattern must cite at least two video ids from the evidence");
  });
  const snapshot = store.snapshot();
  const notFound = new Set(run.notFound);
  const rules: TextRules = {
    handles: new Set([...snapshot.videos.map((v) => v.author), ...snapshot.creators.map((c) => c.handle)].filter((h) => !notFound.has(h))),
    evidenceText: evidenceText(snapshot),
  };
  const textCheck = (label: string, text: string): string => {
    const { figures, handles } = textProblems(text, rules);
    if (figures.length) fail(label, `${FIGURES_FAILURE} ${figures.join(", ")} are not allowed; write no numbers or number words, the code adds every figure`);
    if (handles.length) fail(label, `creators ${handles.join(", ")} are not in the evidence; name only creators you saw (the code lists those not found)`);
    return figures.length || handles.length ? keepSupportedSentences(text, rules) : text;
  };
  const written = creators.map((c) => ({
    ...c,
    criteria: c.criteria.map((k) => ({ ...k, criterion: textCheck(`@${c.handle} criterion`, k.criterion) })).filter((k) => k.criterion),
  }));
  const checked = applyChecks(store, written, args.checks, run.nowSec);
  lookedUpOutside(store, checked.removed, run.lookedUp, fail);
  // A nominee that misses nothing is listed whether or not close matches are shown.
  const exact = new Set(checked.creators.map((c) => creatorKey(c.platform, c.handle)));
  const admitted = admitClose({ store, checks: args.checks, nowSec: run.nowSec, exact }, [...checked.oneMiss.map(nominated), ...args.closeNamed]);
  const closeFound = closeShown(checked.creators.length, run.wanted) ? admitted : { ...admitted, close: [], notes: [] };
  const sections = args.sections.map((s, i) => ({ ...s, heading: textCheck(`section ${i + 1} heading`, s.heading), reason: textCheck(`section ${i + 1} reason`, s.reason) }));
  const answer = withoutCreatorList(textCheck("answer", args.answer), checked.creators.map((c) => c.handle), fail);
  const kept: FinishArgs = {
    answer,
    checks: args.checks,
    checksReadBy: args.checksReadBy,
    checkProblems: [],
    creators: [...checked.creators, ...closeFound.meets],
    closeNamed: [],
    close: closeFound.close,
    excluded: checked.excluded,
    videos: videos.map((v) => ({ ...v, note: textCheck(`video ${v.video_id} note`, v.note) })),
    patterns: patterns.map((p) => ({ ...p, pattern: textCheck("pattern", p.pattern) })).filter((p) => p.pattern),
    sections,
    assumptions: args.assumptions.map((a) => textCheck("assumption", a)).filter(Boolean),
    limits_note: textCheck("limits_note", args.limits_note),
    labels: args.labels,
    codeSentences: args.codeSentences,
    followUps: args.followUps.filter((q) => suggestable(q, rules.handles)),
  };
  return { failures, notes: closeFound.notes, kept };
}

/** A link in a suggestion: "Find more like https://www.tiktok.com/@ghost" names a creator the mention check cannot see. */
const LINK = /\b(?:https?:\/\/|www\.)/i;

/** A mention as `MENTION` reads it, but from one character, so "@x" of an unseen creator is caught too. */
const SUGGESTED_MENTION = /(?<![\w@/])@([A-Za-z0-9._]{0,29}[A-Za-z0-9_])(?![\w]|\.\w)/g;

/**
 * A follow-up suggestion is a question, not a claim, so it may hold numbers ("Expand to 50k followers"). One
 * with a contact detail, or naming a creator not in the evidence, is dropped; the finish is never sent back for it.
 */
function suggestable(question: string, handles: ReadonlySet<string>): boolean {
  if (question.includes(CONTACT_PLACEHOLDER) || LINK.test(question) || cleanUserText(question, handles).removed > 0) return false;
  return [...question.matchAll(SUGGESTED_MENTION)].every((m) => handles.has((m[1] ?? "").toLowerCase()));
}

/**
 * A creator whose profile the code looked up for the finish, and whose follower count breaks a limit
 * the question set, is a failed claim, as is one whose home country (which only a lookup gives) breaks
 * the question's country limit, so a finish with a retry left is sent back to replace them.
 */
function lookedUpOutside(store: EvidenceStore, removed: Removed[], lookedUp: ReadonlySet<string> | undefined, fail: Fail): void {
  for (const r of removed) {
    const followers = lookedUp?.has(creatorKey(r.platform, r.handle)) ? r.failed.filter((c) => c.kind === "followers_at_most" || c.kind === "followers_at_least") : [];
    const home = store.getCountry(r.handle, r.platform)?.country;
    const country = home ? r.failed.filter((c) => c.kind === "proof_region") : [];
    const facts = [
      followers.length ? `the follower count is outside the question's limit (${followers.map(checkLabel).join("; ")})` : "",
      home && country.length ? `the creator is ${basedIn(home)}, not ${countryInText(String(country[0]?.value))} as the question asks` : "",
    ].filter(Boolean);
    if (facts.length) fail(creatorRef(r.platform, r.handle), `the code looked this creator up: ${facts.join("; ")}; remove them and list a creator who fits`);
  }
}

/** A creator the checks removed for one miss, nominated as close with the first content claim it was given as its topic. */
function nominated(c: FinishCreator): FinishClose {
  const topic = c.criteria.find((k) => !k.check && k.state === "supported" && k.evidence_id);
  return { handle: c.handle, platform: c.platform, proof_video_id: c.proof_video_id, evidence_id: topic?.evidence_id ?? null };
}

/**
 * The direct answer is the summary above the sections, which the display object always has when
 * there are creators, so it must not repeat the list of handles (round 4, E2): a sentence naming two
 * or more of the answer's creators is dropped.
 */
function withoutCreatorList(answer: string, handles: string[], fail: Fail): string {
  const names = (s: string): number => handles.filter((h) => new RegExp(`@${h.replace(/\./g, "\\.")}(?!\\w|\\.\\w)`, "i").test(s)).length;
  const kept = splitSentences(answer).filter((s) => names(s) < 2 || fail(`answer sentence "${s}"`, "it lists creators; the sections show them, so the answer is a summary"));
  return kept.join(" ");
}

/**
 * A best or group section names creators the finish lists in `creators`; one it never lists there
 * would vanish from the answer, which once left it with no creator and no text (a6, 2026-12-05).
 */
function unlistedSectionMembers(args: FinishArgs, fail: Fail): void {
  const keys = args.creators.map((c) => creatorKey(c.platform, c.handle));
  const handles = new Set(args.creators.map((c) => c.handle));
  // A bare @handle is listed when any creator has it; one on both networks is placed when the sections are settled.
  const listed = (m: string): boolean => (/^(?:tt|ig):/i.test(m) ? memberKey(m, keys) !== null : handles.has(m.replace(/^@/, "").toLowerCase()));
  args.sections.forEach((s, i) => {
    if (s.kind === "pattern") return;
    for (const m of s.members.filter((member) => !listed(member))) {
      fail(`section ${i + 1} ${/^(?:tt|ig):/i.test(m) ? m : `@${m.replace(/^@/, "").toLowerCase()}`}`, "this creator is in a section but not in creators; list it in creators with its proof video, or remove it from the section");
    }
  });
}

const NAMES: Record<Platform, string> = { tiktok: "TikTok", instagram: "Instagram" };

/** A creator is listed once per network, with a proof video of its own on that network. */
function checkCreator(store: EvidenceStore, c: FinishCreator, seen: Set<string>, fail: Fail): boolean {
  const label = creatorRef(c.platform, c.handle);
  const key = creatorKey(c.platform, c.handle);
  if (seen.has(key)) return fail(label, "listed twice");
  seen.add(key);
  const proof = store.getVideo(c.proof_video_id);
  if (!proof) return fail(label, `proof video ${c.proof_video_id || "(none)"} is not in the evidence`);
  const on = proof.platform ?? "tiktok";
  if (on !== c.platform) return fail(label, `proof video ${proof.id} is on ${NAMES[on]}, not ${NAMES[c.platform]}`);
  if (proof.author !== c.handle) return fail(label, `proof video ${proof.id} is by @${proof.author}, not @${c.handle}`);
  return true;
}

/**
 * A criterion the model writes is about content. A supported or contradicted one must cite text that
 * exists and belongs to the creator: a caption, a non-empty transcript, a watched video's
 * observations, or a bio. Whether that text shows the claim is the verifier's call, later. Size,
 * views, recency and region are the answer's declared checks, applied by the code.
 */
function criterionOrNothing(store: EvidenceStore, c: FinishCreator, k: FinishCriterion, fail: Fail): FinishCriterion[] {
  const label = `@${c.handle} "${k.criterion}"`;
  if (!k.criterion) return fail(label, "criterion text is empty") || [];
  if (k.state === "unknown") return [{ ...k, evidence_id: null }];
  if (!k.evidence_id) return fail(label, `a ${k.state} criterion needs an evidence id`) || [];
  const ref = resolveEvidence(store, k.evidence_id, c.platform);
  if (!ref) return fail(label, `evidence ${k.evidence_id} is not in the evidence store`) || [];
  if (ref.author !== c.handle || ref.platform !== c.platform) return fail(label, `evidence ${k.evidence_id} belongs to ${creatorRef(ref.platform, ref.author)}, not ${creatorRef(c.platform, c.handle)}`) || [];
  if (!ref.text) return fail(label, `evidence ${k.evidence_id} holds no text that could show this; cite a caption, transcript, watched video or bio, declare a check, or mark it unknown`) || [];
  return [k];
}
