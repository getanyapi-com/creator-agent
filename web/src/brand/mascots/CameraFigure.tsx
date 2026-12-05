import type { MarkProps } from "../mark";

/** The figure's own canvas: wider than tall, room for the camera on its tripod and the phone held up beside it. */
export const CAMERA_FIGURE_VIEWBOX = "0 0 240 200";

const LINE = 4;
/** The tripod's head, where the legs meet the body and the point the camera leans about. */
const HEAD = { x: 84, y: 150 };
/** Degrees the camera leans toward the phone, so it reads as drawn in rather than standing by. */
const LEAN = 6;
/** Where both reel eyes look, on the canvas: the middle of the phone's screen. */
const SCREEN = { x: 208, y: 112 };
const REELS = [
  { cx: 62, cy: 58, r: 30 },
  { cx: 120, cy: 62, r: 28 },
];
/** The reel's flange, the band of body colour round the white of the eye. */
const RIM = 5;
const PUPIL = 11;
/** The film running out of the back reel and into the body, behind everything. */
const FILM = "M42 112C18 112 14 80 34 72";

/** The screen's middle in the leaning camera's own coordinates, so the pupils aim at it after the lean. */
function screenInCamera() {
  const a = (-LEAN * Math.PI) / 180;
  const dx = SCREEN.x - HEAD.x;
  const dy = SCREEN.y - HEAD.y;
  return { x: HEAD.x + dx * Math.cos(a) - dy * Math.sin(a), y: HEAD.y + dx * Math.sin(a) + dy * Math.cos(a) };
}

/** A reel eye's pupil, pushed toward the screen as far as the white allows. */
function pupilCentre(cx: number, cy: number, r: number) {
  const target = screenInCamera();
  const dx = target.x - cx;
  const dy = target.y - cy;
  const travel = (r - RIM - PUPIL - 1) / Math.hypot(dx, dy);
  return { x: cx + dx * travel, y: cy + dy * travel };
}

/** Camera, whole: an old movie camera on tripod legs, leaning in to the phone it holds up, both reel eyes on the video. */
export function CameraFigure({ colors }: MarkProps) {
  return (
    <>
      <g stroke={colors.line} strokeWidth={LINE + 1} strokeLinecap="round" fill="none">
        <path d={`M${HEAD.x} ${HEAD.y}L58 190`} />
        <path d={`M${HEAD.x} ${HEAD.y}L86 192`} />
        <path d={`M${HEAD.x} ${HEAD.y}L112 188`} />
        <path d="M122 154Q178 172 187 124" />
      </g>
      <g transform={`rotate(${LEAN} ${HEAD.x} ${HEAD.y})`}>
        <path d={FILM} fill="none" stroke={colors.line} strokeWidth={12} strokeLinecap="round" />
        <path d={FILM} fill="none" stroke={colors.cameraLens} strokeWidth={6} strokeLinecap="round" />
        <path d={FILM} fill="none" stroke={colors.sclera} strokeWidth={2} strokeDasharray="3 4" />
        <rect x={36} y={94} width={98} height={58} rx={12} fill={colors.cameraBody} stroke={colors.line} strokeWidth={LINE} />
        <path d="M134 108L160 98V148L134 138Z" fill={colors.cameraLens} stroke={colors.line} strokeWidth={LINE} strokeLinejoin="round" />
        {REELS.map(({ cx, cy, r }) => {
          const p = pupilCentre(cx, cy, r);
          return (
            <g key={cx}>
              <circle cx={cx} cy={cy} r={r} fill={colors.cameraBody} stroke={colors.line} strokeWidth={LINE} />
              <circle cx={cx} cy={cy} r={r - RIM} fill={colors.sclera} />
              <circle cx={p.x} cy={p.y} r={PUPIL} fill={colors.pupil} />
              <circle cx={p.x + 3.5} cy={p.y - 3.5} r={3} fill={colors.sclera} />
            </g>
          );
        })}
      </g>
      <rect x={184} y={70} width={48} height={86} rx={9} fill={colors.cameraLens} stroke={colors.line} strokeWidth={LINE} />
      <rect x={189} y={77} width={38} height={72} rx={4} fill={colors.iris} />
      <circle cx={208} cy={102} r={8} fill={colors.sclera} />
      <path d="M194 134Q208 112 222 134Z" fill={colors.sclera} />
      <rect x={193} y={141} width={30} height={2.5} rx={1.25} fill={colors.sclera} />
      <circle cx={187} cy={124} r={7} fill={colors.cameraBody} stroke={colors.line} strokeWidth={LINE} />
    </>
  );
}
