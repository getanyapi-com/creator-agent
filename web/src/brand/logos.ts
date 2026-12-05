import { mascotLogo, type Logo } from "./mascot";
import { CAMERA_TOKENS } from "./mascots/cameraColors";
import { CameraFace } from "./mascots/CameraFace";
import { CAMERA_FIGURE_VIEWBOX, CameraFigure } from "./mascots/CameraFigure";
import { CAT_TOKENS } from "./mascots/catColors";
import { CatFace } from "./mascots/CatFace";
import { CAT_FIGURE_VIEWBOX, CatFigure } from "./mascots/CatFigure";
import { EYES_TOKENS } from "./mascots/eyesColors";
import { EyesFace } from "./mascots/EyesFace";
import { EYES_FIGURE_VIEWBOX, EyesFigure } from "./mascots/EyesFigure";
import { OWL_TOKENS } from "./mascots/owlColors";
import { OwlFace } from "./mascots/OwlFace";
import { OWL_FIGURE_VIEWBOX, OwlFigure } from "./mascots/OwlFigure";
import { POTATO_TOKENS } from "./mascots/potatoColors";
import { PotatoFace } from "./mascots/PotatoFace";
import { POTATO_FIGURE_VIEWBOX, PotatoFigure } from "./mascots/PotatoFigure";
import { RACCOON_TOKENS } from "./mascots/raccoonColors";
import { RaccoonFace } from "./mascots/RaccoonFace";
import { RACCOON_FIGURE_VIEWBOX, RaccoonFigure } from "./mascots/RaccoonFigure";

export type { Logo } from "./mascot";

/**
 * The mascots shown side by side until one is picked; then the rest, their files, their tokens and the dev bar's
 * switcher go, and the picked one is the only logo.
 */
export const LOGOS: readonly [Logo, ...Logo[]] = [
  mascotLogo("A", { name: "Eyes", tokens: EYES_TOKENS, Face: EyesFace, Figure: EyesFigure, figureViewBox: EYES_FIGURE_VIEWBOX }),
  mascotLogo("B", { name: "Owl", tokens: OWL_TOKENS, Face: OwlFace, Figure: OwlFigure, figureViewBox: OWL_FIGURE_VIEWBOX }),
  mascotLogo("C", { name: "Raccoon", tokens: RACCOON_TOKENS, Face: RaccoonFace, Figure: RaccoonFigure, figureViewBox: RACCOON_FIGURE_VIEWBOX }),
  mascotLogo("D", { name: "Potato", tokens: POTATO_TOKENS, Face: PotatoFace, Figure: PotatoFigure, figureViewBox: POTATO_FIGURE_VIEWBOX }),
  mascotLogo("E", { name: "Cat", tokens: CAT_TOKENS, Face: CatFace, Figure: CatFigure, figureViewBox: CAT_FIGURE_VIEWBOX }),
  mascotLogo("F", { name: "Camera", tokens: CAMERA_TOKENS, Face: CameraFace, Figure: CameraFigure, figureViewBox: CAMERA_FIGURE_VIEWBOX }),
];

/** The logo shown when none is chosen in the URL, and the only one a production build shows. Not a pick: the first. */
export const DEFAULT_LOGO = LOGOS[0];

/** The logo with this letter, or the default for anything else. */
export function logoById(id: string | null | undefined): Logo {
  return LOGOS.find((logo) => logo.id === id) ?? DEFAULT_LOGO;
}
