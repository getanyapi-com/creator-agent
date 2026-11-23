"use client";

import { useRef } from "react";
import { useViewState } from "@/dev/useViewState";
import { MARK_VIEWBOX, PAGE_MARK_COLORS } from "./mark";
import { useGaze } from "./useGaze";

/** The logo, drawn in the page's tokens so it follows the theme. `className` sets its size. Decorative: the name beside it says what it is. */
export function Logo({ className }: { className: string }) {
  const [{ logo }] = useViewState();
  const ref = useRef<SVGSVGElement>(null);
  const gaze = useGaze(ref, logo.moves);
  const { Mark } = logo;
  return (
    <svg ref={ref} viewBox={MARK_VIEWBOX} className={className} aria-hidden="true" data-logo={logo.id}>
      <Mark colors={PAGE_MARK_COLORS} gaze={gaze} />
    </svg>
  );
}
