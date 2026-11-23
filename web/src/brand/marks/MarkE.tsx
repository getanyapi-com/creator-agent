import type { MarkProps } from "../mark";

/** Logo E, "researcher": eyes behind thick square-ish glasses, reading closely. */
export function MarkE({ colors }: MarkProps) {
  return (
    <>
      <path d="M13.6 14.2Q16 12.4 18.4 14.2" fill="none" stroke={colors.line} strokeWidth={2.4} strokeLinecap="round" />
      {[8.2, 23.8].map((cx) => (
        <g key={cx}>
          <rect x={cx - 6} y={10} width={12} height={11} rx={3.6} fill={colors.sclera} stroke={colors.line} strokeWidth={2.6} />
          <circle cx={cx + 0.8} cy={16.6} r={2.3} fill={colors.pupil} />
        </g>
      ))}
    </>
  );
}
