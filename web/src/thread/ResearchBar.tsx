"use client";

import { useState } from "react";
import { LiveNote } from "@/components/LiveNote";
import type { CostView, ReplayStep } from "@/data/types";
import { formatDuration, formatUsd, plural } from "@/lib/format";
import type { RunProgress } from "@/lib/useReplay";
import { StepList } from "@/thread/StepList";

/** While running, the newest steps; this many keeps the bar a fixed, short height. */
const LIVE_STEPS = 3;

interface Props {
  steps: readonly ReplayStep[];
  cost: CostView;
  progress: RunProgress;
}

/** The research: a live card with spend and the newest steps while it runs, one quiet line with the steps on request after. */
export function ResearchBar({ steps, cost, progress }: Props) {
  return progress.live ? <LiveResearch steps={steps} cost={cost} elapsedMs={progress.elapsedMs} /> : <ResearchDetails steps={steps} cost={cost} />;
}

function LiveResearch({ steps, cost, elapsedMs }: { steps: readonly ReplayStep[]; cost: CostView; elapsedMs: number | null }) {
  const spent = steps.at(-1)?.runningUsd ?? 0;
  const share = cost.limitUsd === null || cost.limitUsd === 0 ? null : Math.min(1, spent / cost.limitUsd);
  return (
    <section aria-label="Research" className="rounded-card border bg-surface">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <p className="min-w-0 basis-full text-small font-medium sm:basis-auto sm:flex-1">
          Researching, {plural(steps.length, "step")} in {formatDuration(elapsedMs) ?? ""}
        </p>
        <p className="mr-auto font-mono text-mono sm:mr-0">
          {formatUsd(spent)}
          {cost.limitUsd !== null && <span className="text-fg-subtle"> of {formatUsd(cost.limitUsd)}</span>}
        </p>
      </div>
      {share !== null && (
        <div className="mx-4 h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
          <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${share * 100}%` }} />
        </div>
      )}
      <div className="px-4 pt-1 pb-2">
        {steps.length === 0 ? <p className="py-2 text-small text-fg-muted">Starting...</p> : <StepList steps={steps.slice(-LIVE_STEPS)} />}
        <LiveNote className="border-t pt-2" />
      </div>
    </section>
  );
}

function ResearchDetails({ steps, cost }: { steps: readonly ReplayStep[]; cost: CostView }) {
  const [expanded, setExpanded] = useState(false);
  const duration = formatDuration(cost.wallMs);
  const parts = [
    duration === null ? "Researched" : `Researched in ${duration}`,
    cost.dataCalls === null ? null : plural(cost.dataCalls, "call"),
    formatUsd(cost.totalUsd),
  ].filter((part) => part !== null);
  return (
    <section aria-label="Research">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-fg-subtle">
        <p>{parts.join(" · ")}</p>
        {steps.length > 0 && (
          <button
            type="button"
            className="rounded-control px-1.5 py-0.5 font-medium text-fg-muted transition-motion hover:bg-surface-2 hover:text-fg"
            aria-expanded={expanded}
            onClick={() => setExpanded((on) => !on)}
          >
            {expanded ? "Hide steps" : "Show steps"}
          </button>
        )}
      </div>
      {expanded && (
        <div className="mt-2 rounded-card border bg-surface px-4 py-2">
          <StepList steps={steps} />
        </div>
      )}
    </section>
  );
}
