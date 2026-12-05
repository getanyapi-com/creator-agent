import type { ColorTokens, Colors } from "../mascot";

/** Cat's colours: the mark's eyes and outline, its ginger fur, and the screen of the phone it watches. */
export const CAT_TOKENS = {
  sclera: "mark-sclera",
  pupil: "mark-pupil",
  line: "mark-line",
  fur: "mascot-cat-fur",
  screen: "mascot-cat-screen",
} as const satisfies ColorTokens<string>;

export type CatColors = Colors<keyof typeof CAT_TOKENS>;
