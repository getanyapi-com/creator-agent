import type { MarkProps } from "../mark";

const RX = 6.6;
const RY = 5.6;
/** Where the heavy upper lid stops, one unit above the middle of the eye. */
const LID_Y = 15;
/** How far either side of the middle the lid meets the edge of the eye, from the ellipse at LID_Y. */
const LID_HALF = RX * Math.sqrt(1 - ((16 - LID_Y) / RY) ** 2);

/** Logo C, "side-eye": wide eyes under heavy flat lids, pupils pushed to the corner. Not convinced until it sees the video. */
export function MarkC({ colors }: MarkProps) {
  return (
    <>
      {[9.2, 22.8].map((cx) => (
        <g key={cx}>
          <ellipse cx={cx} cy={16} rx={RX} ry={RY} fill={colors.sclera} />
          <circle cx={cx + 3.2} cy={17.6} r={2.5} fill={colors.pupil} />
          <path d={`M${cx - LID_HALF} ${LID_Y}A${RX} ${RY} 0 0 1 ${cx + LID_HALF} ${LID_Y}Z`} fill={colors.pupil} />
          <ellipse cx={cx} cy={16} rx={RX} ry={RY} fill="none" stroke={colors.line} strokeWidth={2} />
        </g>
      ))}
    </>
  );
}
