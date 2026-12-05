import type { Gaze } from "../mark";
import type { CatColors } from "./catColors";

/** The head on the mark's 32-unit square: a wide skull, two ears, a soft jowl. */
const HEAD =
  "M5 13.5 L5.6 3.4 L12.4 8.6 Q16 7.6 19.6 8.6 L26.4 3.4 L27 13.5 Q30 16.8 29.6 21.4 Q28.8 29 16 29.4 Q3.2 29 2.4 21.4 Q2 16.8 5 13.5 Z";
const EYE_X = [9.8, 22.2];
const EYE_Y = 18.2;
const EYE_R = 5.7;
/** Blown wide, the way a cat's pupils go when it stares at a screen: most of the eye, a rim of white left. */
const PUPIL_R = 4.1;
const STROKE = 2;
/** At rest it looks a little down, into the phone held below it. */
const REST: Gaze = { x: 0, y: 0.5 };

/** Cat's face: the small mark. Two staring eyes with the phone's screen caught in each pupil. */
export function CatFace({ colors, gaze = REST }: { colors: CatColors; gaze?: Gaze }) {
  // The pupil may travel only as far as keeps a hair of white round it.
  const travel = EYE_R - PUPIL_R - 0.4;
  const dx = gaze.x * travel;
  const dy = gaze.y * travel;
  return (
    <>
      <path d={HEAD} fill={colors.fur} stroke={colors.line} strokeWidth={STROKE} strokeLinejoin="round" />
      {EYE_X.map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy={EYE_Y} r={EYE_R} fill={colors.sclera} />
          <circle cx={cx + dx} cy={EYE_Y + dy} r={PUPIL_R} fill={colors.pupil} />
          {/* The phone, reflected: a small upright screen of light in the pupil. */}
          <rect x={cx + dx - 2.2} y={EYE_Y + dy - 2.8} width={1.8} height={3} rx={0.5} fill={colors.sclera} />
        </g>
      ))}
      <path d="M14.6 24 H17.4 L16 25.6 Z" fill={colors.line} stroke={colors.line} strokeWidth={0.6} strokeLinejoin="round" />
    </>
  );
}
