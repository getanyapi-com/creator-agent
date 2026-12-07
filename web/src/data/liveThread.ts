import { formatUsd } from "@/lib/format";
import { toThread } from "./adapter";
import type { LiveRun } from "./live";
import { progressSteps } from "./steps";
import type { ThreadView } from "./types";

/** What heads the page for anyone but the asker before the core's display object, whose question has passed its gate, exists. */
const UNSHOWN_QUESTION = { running: "A question is being researched.", failed: "This question stopped before it was answered." };

/**
 * A live question as the thread page renders it: through the adapter once the display object exists;
 * before that, the question, the core's progress events as steps and the money spent so far.
 */
export function liveThread(run: LiveRun): ThreadView {
  // Evidence ids carry the turn's id, so the turns of one thread, shown on one page, never share one.
  if (run.display !== null) return toThread({ ...run, display: run.display, media: (name) => run.media[name], evidencePrefix: `${run.id}:` });
  const steps = progressSteps(run.progress);
  const spentUsd = steps.at(-1)?.runningUsd ?? 0;
  const stopped =
    spentUsd === 0
      ? `${run.error ?? ""} Nothing was spent.`
      : `The research stopped before it could answer. ${run.error ?? ""} It spent ${formatUsd(spentUsd)} of the ${formatUsd(run.limitUsd)} limit.`;
  return {
    id: run.id,
    question: run.question ?? (run.status === "failed" ? UNSHOWN_QUESTION.failed : UNSHOWN_QUESTION.running),
    tier: run.tier,
    walletStop: run.walletStop,
    askedAt: run.askedAt,
    finishedBy: null,
    answer: run.status === "failed" ? [{ text: stopped.replace(/\s+/g, " "), label: "other" }] : [],
    criteriaLine: null,
    creators: [],
    sections: [],
    close: null,
    patterns: [],
    assumptions: [],
    limits: [],
    budgetNote: null,
    notFoundByPlatform: [],
    cost: { limitUsd: run.limitUsd, totalUsd: spentUsd, dataCalls: null, modelTurns: steps.filter((s) => s.kind === "think").length, wallMs: run.wallMs },
    steps,
    evidence: {},
    followUps: [],
  };
}

/** A thread's turns in order, its first question then each follow-up, each with the view the page renders. */
export function liveTurns(root: LiveRun): { run: LiveRun; thread: ThreadView }[] {
  return [root, ...(root.followUps ?? [])].map((run) => ({ run, thread: liveThread(run) }));
}
