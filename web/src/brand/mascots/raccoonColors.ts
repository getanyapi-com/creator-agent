import type { ColorTokens, Colors } from "../mascot";

/** The raccoon's colours: the mark's eyes, grey fur, the dark mask, the pale brows and muzzle, and the phone's screen. */
export const RACCOON_TOKENS = {
  sclera: "mark-sclera",
  pupil: "mark-pupil",
  iris: "mark-iris",
  fur: "mascot-raccoon-fur",
  mask: "mascot-raccoon-mask",
  pale: "mascot-raccoon-pale",
} as const satisfies ColorTokens<string>;

export type RaccoonColors = Colors<keyof typeof RACCOON_TOKENS>;
