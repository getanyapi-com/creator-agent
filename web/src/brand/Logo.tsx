"use client";

import { useViewState } from "@/dev/useViewState";
import { MARK_VIEWBOX } from "./mark";
import { PAGE_PAINT } from "./mascot";

/** The chosen mascot's face, drawn in the page's tokens so it follows the theme. `className` sets its size. Decorative: the name beside it says what it is. */
export function Logo({ className }: { className: string }) {
  const [{ logo }] = useViewState();
  return (
    <svg viewBox={MARK_VIEWBOX} className={className} aria-hidden="true" data-logo={logo.id}>
      {logo.face(PAGE_PAINT)}
    </svg>
  );
}
