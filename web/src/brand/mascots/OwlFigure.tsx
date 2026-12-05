import { OwlEye } from "./OwlEye";
import type { OwlProps } from "./owlColors";

/** The figure's drawing area: taller than wide, the owl perched with the phone held up before it. */
export const OWL_FIGURE_VIEWBOX = "0 0 120 150";

/** The whole owl on a branch, up late, wings around a phone playing a reel, its face lit by the screen. */
export function OwlFigure({ colors }: OwlProps) {
  return (
    <>
      <path d="M14 140H106" stroke={colors.line} strokeWidth={4} strokeLinecap="round" />
      <path
        d="M22 18Q40 24 46 32Q60 40 74 32Q80 24 98 18Q101 38 99 62C101 100 93 136 60 136C27 136 19 100 21 62Q19 38 22 18Z"
        fill={colors.body}
        stroke={colors.line}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <path d="M24.5 56a20.5 20.5 0 1 0 41 0a20.5 20.5 0 1 0 -41 0ZM54.5 56a20.5 20.5 0 1 0 41 0a20.5 20.5 0 1 0 -41 0Z" fill={colors.screen} fillOpacity={0.4} />
      <OwlEye colors={colors} cx={45} cy={56} r={14} lookX={1.6} lookY={5} />
      <OwlEye colors={colors} cx={75} cy={56} r={14} lookX={-1.6} lookY={5} />
      <path d="M55 67Q60 64.5 65 67Q64 74 60 79Q56 74 55 67Z" fill={colors.beak} />
      <rect x={43} y={82} width={34} height={54} rx={5} fill={colors.pupil} />
      <rect x={46} y={86} width={28} height={46} rx={2.5} fill={colors.screen} />
      <circle cx={60} cy={102} r={4} fill={colors.pupil} fillOpacity={0.3} />
      <path d="M52 116Q52 108 60 108Q68 108 68 116Z" fill={colors.pupil} fillOpacity={0.3} />
      {[100, 106, 112].map((cy) => (
        <circle key={cy} cx={70} cy={cy} r={1.4} fill={colors.sclera} />
      ))}
      <rect x={49} y={121} width={14} height={1.8} rx={0.9} fill={colors.sclera} />
      <rect x={49} y={124.5} width={9} height={1.8} rx={0.9} fill={colors.sclera} />
      <rect x={49} y={128.5} width={22} height={1.2} rx={0.6} fill={colors.pupil} fillOpacity={0.3} />
      <rect x={49} y={128.5} width={9} height={1.2} rx={0.6} fill={colors.sclera} />
      <path
        d="M23 70Q20 102 45 114Q49 111 45.5 106Q48 98 44 93Q38 80 23 70Z"
        fill={colors.body}
        stroke={colors.line}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <path
        d="M97 70Q100 102 75 114Q71 111 74.5 106Q72 98 76 93Q82 80 97 70Z"
        fill={colors.body}
        stroke={colors.line}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      {[50, 70].map((x) => (
        <path key={x} d={`M${x - 2.6} 135.5L${x - 3.2} 139M${x} 135.5V139.5M${x + 2.6} 135.5L${x + 3.2} 139`} stroke={colors.beak} strokeWidth={2.6} strokeLinecap="round" />
      ))}
    </>
  );
}
