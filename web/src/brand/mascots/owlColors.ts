import { PAGE_MARK_COLORS, type MarkColors } from "../mark";

/** The owl's colours: the mark's eyes and outline, plus its feathers, its beak and feet, and the lit screen it watches. */
export interface OwlColors extends MarkColors {
  body: string;
  beak: string;
  screen: string;
}

export interface OwlProps {
  colors: OwlColors;
}

/** The owl's colours on the page: the tokens in src/styles/tokens.css, which the dark theme redefines. */
export const PAGE_OWL_COLORS: OwlColors = {
  ...PAGE_MARK_COLORS,
  body: "var(--mascot-owl-body)",
  beak: "var(--mascot-owl-beak)",
  screen: "var(--mascot-owl-screen)",
};
