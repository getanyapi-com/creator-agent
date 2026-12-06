import type { PotatoColors } from "./potatoColors";

interface PotatoEyeProps {
  colors: PotatoColors;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** Where the pupil sits, as an offset from the eye's centre. */
  look: { x: number; y: number };
  stroke: number;
  /** A catchlight on the pupil; left off where it would be a lone pixel. */
  shine?: boolean;
}

/** One of Potato's eyes: a white with an outline and a pupil looking at the phone. */
export function PotatoEye({ colors, cx, cy, rx, ry, look, stroke, shine = false }: PotatoEyeProps) {
  const r = rx * 0.55;
  return (
    <>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={colors.sclera} stroke={colors.line} strokeWidth={stroke} />
      <circle cx={cx + look.x} cy={cy + look.y} r={r} fill={colors.pupil} />
      {shine && <circle cx={cx + look.x + r * 0.35} cy={cy + look.y - r * 0.35} r={r * 0.32} fill={colors.sclera} />}
    </>
  );
}
