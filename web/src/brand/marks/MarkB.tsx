import type { MarkProps } from "../mark";

/** Logo B, "wide awake": two almond eyes with blue irises and a catchlight, staring straight back at you. */
export function MarkB({ colors }: MarkProps) {
  return (
    <>
      {[9, 23].map((cx) => (
        <g key={cx}>
          <path
            d={`M${cx - 6.6} 16Q${cx} 5 ${cx + 6.6} 16Q${cx} 27 ${cx - 6.6} 16Z`}
            fill={colors.sclera}
            stroke={colors.line}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          <circle cx={cx} cy={16} r={3.4} fill={colors.iris} />
          <circle cx={cx} cy={16} r={1.8} fill={colors.pupil} />
          <circle cx={cx + 1.2} cy={14.8} r={0.9} fill={colors.sclera} />
        </g>
      ))}
    </>
  );
}
