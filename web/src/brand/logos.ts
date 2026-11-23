import type { ComponentType } from "react";
import type { MarkProps } from "./mark";
import { MarkA } from "./marks/MarkA";
import { MarkB } from "./marks/MarkB";
import { MarkC } from "./marks/MarkC";
import { MarkD } from "./marks/MarkD";
import { MarkE } from "./marks/MarkE";

export interface Logo {
  id: string;
  Mark: ComponentType<MarkProps>;
  /** True for the one direction whose pupils follow the visitor. */
  moves: boolean;
}

/**
 * The logo directions shown side by side until one is picked; then the rest, their files and the dev bar's
 * switcher go, and the picked one is the only logo.
 */
export const LOGOS: readonly [Logo, ...Logo[]] = [
  { id: "A", Mark: MarkA, moves: false },
  { id: "B", Mark: MarkB, moves: false },
  { id: "C", Mark: MarkC, moves: false },
  { id: "D", Mark: MarkD, moves: true },
  { id: "E", Mark: MarkE, moves: false },
];

/** The logo shown when none is chosen in the URL, and the only one a production build shows. Not a pick: the first. */
export const DEFAULT_LOGO = LOGOS[0];

/** The logo with this letter, or the default for anything else. */
export function logoById(id: string | null | undefined): Logo {
  return LOGOS.find((logo) => logo.id === id) ?? DEFAULT_LOGO;
}
