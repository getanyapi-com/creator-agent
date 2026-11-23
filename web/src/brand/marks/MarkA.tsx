import type { MarkProps } from "../mark";

/** Logo A, "googly": two round eyes pressed together, big pupils caught looking up and to the right. */
export function MarkA({ colors }: MarkProps) {
  return (
    <>
      {[9.2, 22.8].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy={16} r={6.8} fill={colors.sclera} stroke={colors.line} strokeWidth={2} />
          <circle cx={cx + 1.6} cy={14.8} r={3.6} fill={colors.pupil} />
        </g>
      ))}
    </>
  );
}
