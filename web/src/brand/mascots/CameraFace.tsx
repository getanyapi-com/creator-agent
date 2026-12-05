import type { CameraColors } from "./cameraColors";

/** Camera's face: a movie camera side on, lens to the right, its two film reels the eyes, both looking down at the reel it holds. */
export function CameraFace({ colors }: { colors: CameraColors }) {
  return (
    <>
      <rect x={2.5} y={16} width={21} height={12.5} rx={3} fill={colors.body} stroke={colors.line} strokeWidth={2} />
      <path d="M23.5 19.5L30 16.5V28L23.5 25Z" fill={colors.lens} stroke={colors.line} strokeWidth={2} strokeLinejoin="round" />
      {[8.8, 20.8].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy={9.5} r={6.8} fill={colors.sclera} stroke={colors.line} strokeWidth={2} />
          <circle cx={cx + 1.8} cy={11.2} r={3} fill={colors.pupil} />
        </g>
      ))}
    </>
  );
}
