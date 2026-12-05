"use client";

import { useViewState } from "@/dev/useViewState";
import { PAGE_PAINT } from "./mascot";

/**
 * The chosen mascot whole, watching its reel, in the page's tokens. `className` sets its height; its width follows
 * the drawing's own proportions, so a tall mascot and a wide one share one rule. Decorative.
 */
export function LogoFigure({ className }: { className: string }) {
  const [{ logo }] = useViewState();
  return (
    <svg
      viewBox={logo.figureViewBox}
      className={className}
      style={{ aspectRatio: logo.figureAspect }}
      aria-hidden="true"
      data-logo={logo.id}
    >
      {logo.figure(PAGE_PAINT)}
    </svg>
  );
}
