import type { ColorTokens, Colors } from "../mascot";

/** The Camera mascot's colours: the mark's eyes, outline and screen, its body, and its lens (also the phone's glass). */
export const CAMERA_TOKENS = {
  sclera: "mark-sclera",
  pupil: "mark-pupil",
  line: "mark-line",
  iris: "mark-iris",
  body: "mascot-camera-body",
  lens: "mascot-camera-lens",
} as const satisfies ColorTokens<string>;

export type CameraColors = Colors<keyof typeof CAMERA_TOKENS>;
