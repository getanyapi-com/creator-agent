import { mascotLogo } from "./mascot";
import { POTATO_TOKENS } from "./mascots/potatoColors";
import { PotatoFace } from "./mascots/PotatoFace";
import { POTATO_FIGURE_VIEWBOX, PotatoFigure } from "./mascots/PotatoFigure";

/** The logo: Potato, a couch potato watching reels. */
export const LOGO = mascotLogo({ tokens: POTATO_TOKENS, Face: PotatoFace, Figure: PotatoFigure, figureViewBox: POTATO_FIGURE_VIEWBOX });
