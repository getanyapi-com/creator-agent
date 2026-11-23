import type { Gaze, MarkProps } from "../mark";

const RX = 5.6;
const RY = 8;
const STROKE = 2;
const PUPIL = 2.6;
/** At rest the eyes look a little down, toward the question box under the logo on the home page. */
const REST: Gaze = { x: 0, y: 0.35 };

/** Logo D, "watcher": two tall eyes whose pupils follow what the visitor points at or types into. The one that moves. */
export function MarkD({ colors, gaze = REST }: MarkProps) {
  // The pupil's centre may travel the inner ellipse that keeps the whole pupil inside the eye's outline.
  const dx = gaze.x * (RX - STROKE / 2 - PUPIL);
  const dy = gaze.y * (RY - STROKE / 2 - PUPIL);
  return (
    <>
      {[9.8, 22.2].map((cx) => (
        <g key={cx}>
          <ellipse cx={cx} cy={16} rx={RX} ry={RY} fill={colors.sclera} stroke={colors.line} strokeWidth={STROKE} />
          <circle cx={cx + dx} cy={16 + dy} r={PUPIL} fill={colors.pupil} className="transition-motion motion-reduce:transition-none" />
        </g>
      ))}
    </>
  );
}
