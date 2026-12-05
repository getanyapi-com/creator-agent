import { readLightColors } from "../tokenColors";
import type { OwlColors } from "./owlColors";

/** The owl's colours from the light theme, for the tab icon and social preview drawn on the server. */
export async function owlImageColors(): Promise<OwlColors> {
  const c = await readLightColors([
    "mark-sclera",
    "mark-pupil",
    "mark-line",
    "mark-iris",
    "mascot-owl-body",
    "mascot-owl-beak",
    "mascot-owl-screen",
  ]);
  return {
    sclera: c["mark-sclera"],
    pupil: c["mark-pupil"],
    line: c["mark-line"],
    iris: c["mark-iris"],
    body: c["mascot-owl-body"],
    beak: c["mascot-owl-beak"],
    screen: c["mascot-owl-screen"],
  };
}
