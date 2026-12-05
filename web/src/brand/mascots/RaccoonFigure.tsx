import type { MarkColors } from "../mark";
import { RaccoonFace } from "./RaccoonFace";

/** The figure is drawn on this square. */
export const RACCOON_FIGURE_VIEWBOX = "0 0 240 240";

/** The ringed tail, curling up behind the raccoon on the left. */
const TAIL = "M76 212C44 222 20 200 24 164C26 146 34 132 46 122";
/** The tail measured in rings, dark and grey in turn from behind the body, ending halfway into a grey ring at the tip. */
const RING = 10;
const TAIL_LENGTH = RING * 11.5;
/** The phone, held in front of the raccoon's chest and tipped back toward its face. */
const PHONE = { x: 116, y: 112, width: 50, height: 88, tilt: -10 };
/** The arm on the far side, from the shoulder to the paw on the phone's right edge; the near arm is behind the phone. */
const FAR_ARM = "M138 128C158 136 170 152 169 170";

/** The reel on the screen: a person on camera, the column of buttons at the side and the caption below. */
function Reel({ colors, x, y, width }: { colors: MarkColors; x: number; y: number; width: number }) {
  return (
    <>
      <circle cx={x + width / 2 - 3} cy={y + 34} r={7.5} fill={colors.sclera} />
      <path d={`M${x + 9} ${y + 62}C${x + 9} ${y + 47} ${x + 35} ${y + 47} ${x + 35} ${y + 62}Z`} fill={colors.sclera} />
      {[0, 1, 2].map((i) => (
        <circle key={i} cx={x + width - 9} cy={y + 44 + i * 9} r={2.6} fill={colors.sclera} />
      ))}
      <rect x={x + 9} y={y + 68} width={24} height={3} rx={1.5} fill={colors.sclera} />
      <rect x={x + 9} y={y + 74} width={15} height={3} rx={1.5} fill={colors.sclera} />
    </>
  );
}

/** The raccoon sitting up with a phone in both paws, eyes down on a vertical video. */
export function RaccoonFigure({ colors }: { colors: MarkColors }) {
  const { x, y, width, height, tilt } = PHONE;
  return (
    <>
      <path d={TAIL} fill="none" stroke={colors.mascotRaccoonFur} strokeWidth={30} strokeLinecap="round" />
      <path d={TAIL} fill="none" stroke={colors.mascotRaccoonMask} strokeWidth={22} pathLength={TAIL_LENGTH} strokeDasharray={`${RING} ${RING}`} />
      <ellipse cx={100} cy={168} rx={50} ry={52} fill={colors.mascotRaccoonFur} />
      <ellipse cx={96} cy={188} rx={28} ry={26} fill={colors.mascotRaccoonPale} />
      <ellipse cx={80} cy={218} rx={14} ry={7} fill={colors.mascotRaccoonMask} />
      <ellipse cx={122} cy={218} rx={14} ry={7} fill={colors.mascotRaccoonMask} />
      <g transform="translate(52 30) scale(3)">
        <RaccoonFace colors={colors} gaze={{ x: 0.55, y: 0.85 }} />
      </g>
      <path d={FAR_ARM} fill="none" stroke={colors.mascotRaccoonFur} strokeWidth={15} strokeLinecap="round" />
      <g transform={`rotate(${tilt} ${x + width / 2} ${y + height / 2})`}>
        <rect x={x} y={y} width={width} height={height} rx={10} fill={colors.mascotRaccoonMask} stroke={colors.mascotRaccoonFur} strokeWidth={2.5} />
        <rect x={x + 4} y={y + 6} width={width - 8} height={height - 12} rx={6} fill={colors.iris} />
        <Reel colors={colors} x={x} y={y} width={width} />
        <ellipse cx={x} cy={y + 58} rx={7} ry={9} fill={colors.mascotRaccoonMask} />
        <ellipse cx={x + width} cy={y + 60} rx={7} ry={9} fill={colors.mascotRaccoonMask} />
      </g>
    </>
  );
}
