import type { Gaze, MarkProps } from "../mark";

const EYE_XS = [10, 22];
const EYE_Y = 16.5;
const EYE_R = 4;
const PUPIL_R = 2.4;
/** How far a pupil can travel from the middle of its eye and still sit inside the white. */
const REACH = EYE_R - PUPIL_R - 0.4;
/** Where the pupils rest when nothing moves them: down and a little to the right, on a phone held low. */
const RESTING_GAZE: Gaze = { x: 0.35, y: 0.75 };

/** The head's outline: rounded crown, a pointed tuft of fur at each cheek, a soft chin. */
const HEAD =
  "M16 5.5C23.6 5.5 27.4 9.6 28.4 14.6L31.4 18.8L27.6 20.4C26.2 25.8 21.6 29 16 29C10.4 29 5.8 25.8 4.4 20.4L0.6 18.8L3.6 14.6C4.6 9.6 8.4 5.5 16 5.5Z";
/** The bandit mask: a lobe round each eye, joined over the bridge of the nose, falling away at the cheeks. */
const MASK =
  "M2.6 15.6C5 11.8 10.4 11.4 13.2 13.4L16 15.2L18.8 13.4C21.6 11.4 27 11.8 29.4 15.6C28.4 19.8 25 22.6 21.6 21.6C19.2 20.9 17.6 19.8 16 19.8C14.4 19.8 12.8 20.9 10.4 21.6C7 22.6 3.6 19.8 2.6 15.6Z";

/**
 * The raccoon's face: grey head and ears, pale brows and muzzle, the dark mask with two wide white eyes in it.
 * The masked eyes are the logo; everything else is there so they read as a raccoon's.
 */
export function RaccoonFace({ colors, gaze = RESTING_GAZE }: MarkProps) {
  return (
    <>
      {EYE_XS.map((cx) => (
        <g key={`ear${cx}`}>
          <circle cx={cx < 16 ? 7.4 : 24.6} cy={7.6} r={4.4} fill={colors.mascotRaccoonFur} />
          <circle cx={cx < 16 ? 7.6 : 24.4} cy={7.9} r={2.2} fill={colors.mascotRaccoonMask} />
        </g>
      ))}
      <path d={HEAD} fill={colors.mascotRaccoonFur} />
      <ellipse cx={16} cy={11.4} rx={8.6} ry={3.2} fill={colors.mascotRaccoonPale} />
      <ellipse cx={16} cy={24.2} rx={6.4} ry={4.4} fill={colors.mascotRaccoonPale} />
      <path d={MASK} fill={colors.mascotRaccoonMask} />
      {EYE_XS.map((cx) => (
        <g key={`eye${cx}`}>
          <circle cx={cx} cy={EYE_Y} r={EYE_R} fill={colors.sclera} />
          <circle cx={cx + gaze.x * REACH} cy={EYE_Y + gaze.y * REACH} r={PUPIL_R} fill={colors.pupil} />
        </g>
      ))}
      <ellipse cx={16} cy={22.6} rx={2.3} ry={1.6} fill={colors.mascotRaccoonMask} />
    </>
  );
}
