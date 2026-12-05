import type { ColorTokens, Colors } from "../mascot";

/** The owl's colours: the mark's eyes and outline, plus its feathers, its beak and feet, and the lit screen it watches. */
export const OWL_TOKENS = {
  sclera: "mark-sclera",
  pupil: "mark-pupil",
  line: "mark-line",
  body: "mascot-owl-body",
  beak: "mascot-owl-beak",
  screen: "mascot-owl-screen",
} as const satisfies ColorTokens<string>;

export type OwlColors = Colors<keyof typeof OWL_TOKENS>;

export interface OwlProps {
  colors: OwlColors;
}
