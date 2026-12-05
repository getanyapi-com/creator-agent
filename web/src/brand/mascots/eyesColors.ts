import type { ColorTokens, Colors } from "../mascot";

/** The Eyes mascot's colours: the mark's eyes and outline, and the lit screen of the phone the two of them share. */
export const EYES_TOKENS = {
  sclera: "mark-sclera",
  pupil: "mark-pupil",
  line: "mark-line",
  screen: "mascot-eyes-screen",
} as const satisfies ColorTokens<string>;

export type EyesColors = Colors<keyof typeof EYES_TOKENS>;
