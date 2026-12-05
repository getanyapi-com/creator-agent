import { PotatoEye } from "./PotatoEye";
import type { PotatoColors } from "./potatoColors";

/** The figure's drawing box: wide enough for the couch, tall enough for the phone held up over the potato on it. */
export const POTATO_FIGURE_VIEWBOX = "0 0 260 200";

/** A tube in the potato's outline with skin inside: an arm. */
function Arm({ d, colors }: { d: string; colors: PotatoColors }) {
  return (
    <>
      <path d={d} fill="none" stroke={colors.line} strokeWidth={13} strokeLinecap="round" />
      <path d={d} fill="none" stroke={colors.skin} strokeWidth={7} strokeLinecap="round" />
    </>
  );
}

/** Potato, the whole character: lying back across a couch, feet up on the arm, holding a phone up over itself, eyes on the reel. */
export function PotatoFigure({ colors }: { colors: PotatoColors }) {
  const edge = { stroke: colors.line, strokeWidth: 3, strokeLinejoin: "round" as const };
  const eye = { colors, rx: 15, ry: 17, look: { x: 5, y: -1 }, stroke: 3, shine: true };
  return (
    <>
      <rect x={18} y={52} width={224} height={100} rx={30} fill={colors.couch} {...edge} />
      <rect x={4} y={96} width={50} height={90} rx={22} fill={colors.couch} {...edge} />
      <rect x={206} y={96} width={50} height={90} rx={22} fill={colors.couch} {...edge} />
      <rect x={40} y={136} width={180} height={50} rx={14} fill={colors.couch} {...edge} />
      {[
        [226, 92, -30],
        [238, 106, -14],
      ].map(([cx = 0, cy = 0, tilt = 0]) => (
        <ellipse key={cx} cx={cx} cy={cy} rx={14} ry={8} transform={`rotate(${tilt} ${cx} ${cy})`} fill={colors.skin} {...edge} />
      ))}
      <g transform="translate(118 132) rotate(-8)">
        <path
          d="M-62 -36C-34 -52 22 -50 56 -38C82 -28 86 16 64 32C40 50 -22 52 -54 38C-82 26 -86 -20 -62 -36Z"
          fill={colors.skin}
          {...edge}
        />
        {[
          [-64, 16, 2.5],
          [30, 28, 2.5],
          [58, 4, 2],
        ].map(([cx = 0, cy = 0, r = 0]) => (
          <circle key={cx} cx={cx} cy={cy} r={r} fill={colors.line} />
        ))}
        <PotatoEye {...eye} cx={-44} cy={-10} />
        <PotatoEye {...eye} cx={-10} cy={-16} />
        <path d="M-36 16Q-27 23 -18 15" fill="none" stroke={colors.line} strokeWidth={3} strokeLinecap="round" />
      </g>
      <Arm d="M134 116Q138 100 150 86" colors={colors} />
      <Arm d="M170 114Q180 102 180 88" colors={colors} />
      <g transform="translate(166 62) rotate(-14)">
        <rect x={-16} y={-28} width={32} height={56} rx={6} fill={colors.phone} />
        <rect x={-13} y={-24} width={26} height={48} rx={3} fill={colors.screen} />
        {[-4, 3, 10].map((cy) => (
          <circle key={cy} cx={8} cy={cy} r={1.8} fill={colors.phone} />
        ))}
        <rect x={-9} y={15} width={12} height={2.2} rx={1.1} fill={colors.phone} />
        <rect x={-9} y={19} width={7} height={2.2} rx={1.1} fill={colors.phone} />
      </g>
      {[
        [148, 86],
        [182, 88],
      ].map(([cx = 0, cy = 0]) => (
        <ellipse key={cx} cx={cx} cy={cy} rx={6.5} ry={5.5} fill={colors.skin} {...edge} />
      ))}
    </>
  );
}
