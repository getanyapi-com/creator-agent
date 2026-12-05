import { createElement, type ComponentType, type ReactNode } from "react";

/** How a drawing gets a colour token from src/styles/tokens.css, named without its leading dashes. */
export type Paint = (token: string) => string;

/** On the page every token is its CSS variable, which the dark theme redefines. */
export const PAGE_PAINT: Paint = (token) => `var(--${token})`;

/** A mascot's colours by role (fur, screen...), each role naming the token it is drawn in. */
export type ColorTokens<Role extends string> = Readonly<Record<Role, string>>;

/** The colours a mascot's drawings take: CSS variables on the page, literal colours in a drawn image. */
export type Colors<Role extends string> = Readonly<Record<Role, string>>;

interface Drawings<Role extends string> {
  name: string;
  tokens: ColorTokens<Role>;
  /** The small mark, drawn on MARK_VIEWBOX. */
  Face: ComponentType<{ colors: Colors<Role> }>;
  /** The whole character, drawn on its own `figureViewBox`. */
  Figure: ComponentType<{ colors: Colors<Role> }>;
  figureViewBox: string;
}

/** One logo choice: a mascot, its letter, and its drawings painted in whatever colours the caller gives. */
export interface Logo {
  id: string;
  name: string;
  /** Every token the drawings use, for an image drawn on the server to read. */
  tokens: readonly string[];
  figureViewBox: string;
  /** Width over height of the figure's viewBox. */
  figureAspect: number;
  face(paint: Paint): ReactNode;
  figure(paint: Paint): ReactNode;
}

function aspect(viewBox: string): number {
  const [, , width = 0, height = 0] = viewBox.trim().split(/[\s,]+/).map(Number);
  if (!(width > 0 && height > 0)) throw new Error(`not a viewBox: ${viewBox}`);
  return width / height;
}

/** A mascot as a logo choice. Its colours stay in its own files; this only paints its roles from tokens. */
export function mascotLogo<Role extends string>(id: string, drawings: Drawings<Role>): Logo {
  const { name, tokens, Face, Figure, figureViewBox } = drawings;
  const colors = (paint: Paint) =>
    Object.fromEntries(Object.entries<string>(tokens).map(([role, token]) => [role, paint(token)])) as Colors<Role>;
  return {
    id,
    name,
    tokens: [...new Set(Object.values<string>(tokens))],
    figureViewBox,
    figureAspect: aspect(figureViewBox),
    face: (paint) => createElement(Face, { colors: colors(paint) }),
    figure: (paint) => createElement(Figure, { colors: colors(paint) }),
  };
}
