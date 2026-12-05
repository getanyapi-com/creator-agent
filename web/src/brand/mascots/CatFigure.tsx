import type { MarkColors } from "../mark";
import { CatFace } from "./CatFace";

/** The figure's canvas: the loaf on the left, the phone it watches on the right. */
export const CAT_FIGURE_VIEWBOX = "0 0 340 250";

/** The face's 32-unit square at this scale, so the head on the home page is the tab icon's head. */
const HEAD_SCALE = 4;
const LINE = 2 * HEAD_SCALE;
const TAIL = "M30 214 Q64 228 120 221 Q138 218 142 206";

/** Cat, whole: a loaf with its paws tucked under, head tilted, staring into a phone propped in front of it. */
export function CatFigure({ colors }: { colors: MarkColors }) {
  return (
    <>
      <path
        d="M44 228 H206 Q226 228 226 204 Q226 148 168 140 H96 Q24 146 22 200 Q22 228 44 228 Z"
        fill={colors.catFur}
        stroke={colors.line}
        strokeWidth={LINE}
        strokeLinejoin="round"
      />
      {/* The tail, wrapped round the front of the loaf: an outline stroke under a fur stroke. */}
      <path d={TAIL} fill="none" stroke={colors.line} strokeWidth={12 + 2 * LINE} strokeLinecap="round" />
      <path d={TAIL} fill="none" stroke={colors.catFur} strokeWidth={12} strokeLinecap="round" />
      <g transform={`translate(182 150) rotate(8) scale(${HEAD_SCALE}) translate(-16 -16)`}>
        <CatFace colors={colors} gaze={{ x: 0.92, y: 0.38 }} />
        {/* Whiskers on the phone side only: on the other side they would cross the back and read as scratches. */}
        <path d="M27.4 22.4 L32.6 21.2 M27.4 24.2 L32.6 25" stroke={colors.line} strokeWidth={0.6} strokeLinecap="round" />
      </g>
      {/* The phone, propped up and leaning back toward the cat, its screen turned to us as well. */}
      <g transform="translate(262 104) rotate(-6 29 124)">
        <rect width={58} height={124} rx={12} fill={colors.line} />
        <rect x={4} y={4} width={50} height={116} rx={8} fill={colors.catScreen} />
        <rect x={22} y={9} width={14} height={4} rx={2} fill={colors.line} />
        {/* What is playing: a fish, the one video every cat watches to the end. */}
        <path d="M15 60 Q29 46 43 60 Q29 74 15 60 Z M15 60 L7 52 V68 Z" fill={colors.sclera} />
        <circle cx={35} cy={57} r={2} fill={colors.catScreen} />
        <path d="M10 110 H48" stroke={colors.sclera} strokeOpacity={0.45} strokeWidth={3} strokeLinecap="round" />
        <path d="M10 110 H24" stroke={colors.sclera} strokeWidth={3} strokeLinecap="round" />
      </g>
    </>
  );
}
