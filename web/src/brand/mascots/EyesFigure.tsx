import type { EyesColors } from "./eyesColors";

/** The figure's own canvas: the two of them side by side and the phone they hold up between them. */
export const EYES_FIGURE_VIEWBOX = "10 8 164 180";

const LINE = 3.5;
const BIG = { cx: 64, cy: 70, r: 42 };
const SMALL = { cx: 132, cy: 86, r: 30 };
/** The phone, held up between them, tipped a little toward the small one. */
const PHONE = { x: 80, y: 106, w: 42, h: 72 };

/** A pupil with the phone's screen caught in it as a small upright catchlight. */
function pupil(cx: number, cy: number, r: number, colors: EyesColors) {
  return (
    <>
      <circle cx={cx} cy={cy} r={r} fill={colors.pupil} />
      <rect x={cx + r * 0.2} y={cy - r * 0.62} width={r * 0.3} height={r * 0.5} rx={r * 0.08} fill={colors.sclera} />
    </>
  );
}

/**
 * Eyes, the whole character: two eyeballs, a big one under a flat, settled brow and a small one with a brow raised,
 * pressed together and holding one phone between them, both watching the reel on it.
 */
export function EyesFigure({ colors }: { colors: EyesColors }) {
  const brow = { fill: "none", stroke: colors.line, strokeWidth: 7, strokeLinecap: "round" as const };
  return (
    <>
      <circle cx={BIG.cx} cy={BIG.cy} r={BIG.r} fill={colors.sclera} />
      {pupil(74, 87, 16, colors)}
      <circle cx={BIG.cx} cy={BIG.cy} r={BIG.r} fill="none" stroke={colors.line} strokeWidth={LINE} />
      <path d="M40 22Q62 18 86 26" {...brow} />
      <path d="M114 46Q130 30 150 40" {...brow} />
      <circle cx={SMALL.cx} cy={SMALL.cy} r={SMALL.r} fill={colors.sclera} stroke={colors.line} strokeWidth={LINE} />
      {pupil(127, 97, 14, colors)}
      <g transform={`rotate(5 ${PHONE.x + PHONE.w / 2} ${PHONE.y + PHONE.h / 2})`}>
        <rect x={PHONE.x} y={PHONE.y} width={PHONE.w} height={PHONE.h} rx={8} fill={colors.pupil} stroke={colors.line} strokeWidth={LINE} />
        <rect x={PHONE.x + 4} y={PHONE.y + 5} width={PHONE.w - 8} height={PHONE.h - 10} rx={4} fill={colors.screen} />
        {[0, 1, 2].map((i) => (
          <circle key={i} cx={PHONE.x + PHONE.w - 10} cy={PHONE.y + 30 + i * 9} r={2.4} fill={colors.sclera} />
        ))}
        <rect x={PHONE.x + 9} y={PHONE.y + 53} width={18} height={3} rx={1.5} fill={colors.sclera} />
        <rect x={PHONE.x + 9} y={PHONE.y + 59} width={12} height={3} rx={1.5} fill={colors.sclera} />
      </g>
      <circle cx={79} cy={138} r={6} fill={colors.sclera} stroke={colors.line} strokeWidth={LINE} />
      <circle cx={124} cy={141} r={6} fill={colors.sclera} stroke={colors.line} strokeWidth={LINE} />
    </>
  );
}
