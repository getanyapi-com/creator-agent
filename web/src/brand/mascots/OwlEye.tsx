import type { OwlColors } from "./owlColors";

/** How far down the upper lid has fallen, as a share of the radius above the eye's centre: up far too late. */
const LID = 0.4;
/** The lid is cut from a circle a little wider than the eye, so the eye's anti-aliased edge never shows above it. */
const LID_OVERHANG = 1.04;

export interface OwlEyeProps {
  colors: OwlColors;
  cx: number;
  cy: number;
  r: number;
  /** Where the pupil sits, from the eye's centre, in the drawing's units. */
  lookX: number;
  lookY: number;
}

/** One heavy-lidded owl eye, pupil on the screen below and the screen's light caught in it. */
export function OwlEye({ colors, cx, cy, r, lookX, lookY }: OwlEyeProps) {
  const pupil = r * 0.52;
  const px = cx + lookX;
  const py = cy + lookY;
  const lidY = cy - r * LID;
  const lidR = r * LID_OVERHANG;
  const lidHalf = Math.sqrt(lidR * lidR - (r * LID) ** 2);
  return (
    <>
      <circle cx={cx} cy={cy} r={r} fill={colors.sclera} />
      <circle cx={px} cy={py} r={pupil} fill={colors.pupil} />
      <rect
        x={px - pupil * 0.62}
        y={py - pupil * 0.7}
        width={pupil * 0.34}
        height={pupil * 0.56}
        rx={pupil * 0.08}
        fill={colors.screen}
      />
      <path d={`M${cx - lidHalf} ${lidY}A${lidR} ${lidR} 0 0 1 ${cx + lidHalf} ${lidY}Z`} fill={colors.body} />
    </>
  );
}
