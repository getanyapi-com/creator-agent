import type { MarkColors } from "../mark";

/** The colours Potato is drawn in: the mark's eye tokens plus its own. CSS variables on the page, literal colours in a drawn image. */
export interface PotatoColors extends Pick<MarkColors, "sclera" | "pupil"> {
  skin: string;
  line: string;
  phone: string;
  screen: string;
  couch: string;
}

/** Potato's colours on the page: the tokens in src/styles/tokens.css, which the dark theme redefines. */
export const PAGE_POTATO_COLORS: PotatoColors = {
  sclera: "var(--mark-sclera)",
  pupil: "var(--mark-pupil)",
  skin: "var(--mascot-potato-skin)",
  line: "var(--mascot-potato-line)",
  phone: "var(--mascot-potato-phone)",
  screen: "var(--mascot-potato-screen)",
  couch: "var(--mascot-potato-couch)",
};
