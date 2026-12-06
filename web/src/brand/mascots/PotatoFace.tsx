import { PotatoEye } from "./PotatoEye";
import type { PotatoColors } from "./potatoColors";

const PHONE_TILT = "rotate(-14 23 24)";

/** Potato's face, the small mark on MARK_VIEWBOX: a lumpy potato, wide eyes and a small smile, eyes on the phone it holds. */
export function PotatoFace({ colors }: { colors: PotatoColors }) {
  return (
    <>
      <path
        d="M5 9.4C7.6 4.8 14 3.8 19.6 4.4C25.6 5 29.6 9.2 29.2 15.4C28.8 22.2 24 27.2 16.4 27.6C9.2 28 3.4 24.2 2.8 17.8C2.5 14.6 3.4 12 5 9.4Z"
        fill={colors.skin}
        stroke={colors.line}
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <PotatoEye colors={colors} cx={11} cy={13.8} rx={4.4} ry={5} look={{ x: 1.1, y: 1.6 }} stroke={1.2} />
      <PotatoEye colors={colors} cx={20.6} cy={12.8} rx={4.4} ry={5} look={{ x: 1.1, y: 1.6 }} stroke={1.2} />
      <path d="M9.6 21.6Q11.8 23.4 14.2 21.8" fill="none" stroke={colors.line} strokeWidth={1.2} strokeLinecap="round" />
      <g transform={PHONE_TILT}>
        <rect x={19} y={18.4} width={8} height={11.6} rx={1.6} fill={colors.phone} />
        <rect x={20.4} y={19.8} width={5.2} height={8.8} rx={0.6} fill={colors.screen} />
      </g>
    </>
  );
}
