import type { EyesColors } from "./eyesColors";

const LINE = 2;

/**
 * Eyes, the small mark: the duo's two eyeballs over the top of the phone they share, both looking down into it.
 * The big one watches under a flat, settled brow; the small one, pressed in front of it, raises one.
 */
export function EyesFace({ colors }: { colors: EyesColors }) {
  const brow = { fill: "none", stroke: colors.line, strokeWidth: LINE, strokeLinecap: "round" as const };
  return (
    <>
      <rect x={10.5} y={24} width={11} height={12} rx={2.5} fill={colors.pupil} stroke={colors.line} strokeWidth={1.5} />
      <rect x={12.5} y={26} width={7} height={10} rx={1} fill={colors.screen} />
      <circle cx={11} cy={14} r={8} fill={colors.sclera} stroke={colors.line} strokeWidth={LINE} />
      <circle cx={11.4} cy={17.4} r={3.6} fill={colors.pupil} />
      <circle cx={23} cy={16} r={6.8} fill={colors.sclera} stroke={colors.line} strokeWidth={LINE} />
      <circle cx={22.6} cy={18.6} r={3.2} fill={colors.pupil} />
      <path d="M4.5 2.2Q10.5 1.4 16.5 2.8" {...brow} />
      <path d="M19 6.2Q23 3.4 27.5 4.8" {...brow} />
    </>
  );
}
