import type { ColorTokens, Colors } from "../mascot";

/** Potato's colours: the mark's eyes plus its own skin, outline, phone, screen and couch. */
export const POTATO_TOKENS = {
  sclera: "mark-sclera",
  pupil: "mark-pupil",
  skin: "mascot-potato-skin",
  line: "mascot-potato-line",
  phone: "mascot-potato-phone",
  screen: "mascot-potato-screen",
  couch: "mascot-potato-couch",
} as const satisfies ColorTokens<string>;

export type PotatoColors = Colors<keyof typeof POTATO_TOKENS>;
