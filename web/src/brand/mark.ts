/** Every mark is drawn on this square, so one drawing serves the tab icon, the header and the home page. */
export const MARK_VIEWBOX = "0 0 32 32";

/** The colours a mark is drawn in: CSS variables on the page, literal colours in a drawn image. */
export interface MarkColors {
  sclera: string;
  pupil: string;
  line: string;
  iris: string;
  /** The lit screen of the phone the Eyes mascot watches. */
  eyesScreen: string;
  mascotRaccoonFur: string;
  mascotRaccoonMask: string;
  mascotRaccoonPale: string;
  /** Cat's fur and the screen of the phone it watches. */
  catFur: string;
  catScreen: string;
  /** The Camera mascot's body: the box under its two reel eyes. */
  cameraBody: string;
  /** The Camera mascot's lens, and the glass of the phone it watches. */
  cameraLens: string;
}

/** Where the eyes look: x and y from -1 to 1, 0 0 straight ahead, a length of 1 as far as the pupils can go. */
export interface Gaze {
  x: number;
  y: number;
}

export interface MarkProps {
  colors: MarkColors;
  /** Only the direction that moves is handed one; the others look where they were drawn to look. */
  gaze?: Gaze;
}

/** The colours on the page: the tokens in src/styles/tokens.css, which the dark theme redefines. */
export const PAGE_MARK_COLORS: MarkColors = {
  sclera: "var(--mark-sclera)",
  pupil: "var(--mark-pupil)",
  line: "var(--mark-line)",
  iris: "var(--mark-iris)",
  eyesScreen: "var(--mascot-eyes-screen)",
  mascotRaccoonFur: "var(--mascot-raccoon-fur)",
  mascotRaccoonMask: "var(--mascot-raccoon-mask)",
  mascotRaccoonPale: "var(--mascot-raccoon-pale)",
  catFur: "var(--mascot-cat-fur)",
  catScreen: "var(--mascot-cat-screen)",
  cameraBody: "var(--mascot-camera-body)",
  cameraLens: "var(--mascot-camera-lens)",
};
