import { LOGO } from "./logos";
import { PAGE_PAINT } from "./mascot";

/** The mascot whole, watching its reel, in the page's tokens. `className` sets its height; its width follows the drawing's own proportions. Decorative. */
export function LogoFigure({ className }: { className: string }) {
  return (
    <svg viewBox={LOGO.figureViewBox} className={className} style={{ aspectRatio: LOGO.figureAspect }} aria-hidden="true">
      {LOGO.figure(PAGE_PAINT)}
    </svg>
  );
}
