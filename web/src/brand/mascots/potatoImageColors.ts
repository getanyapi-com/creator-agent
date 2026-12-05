import { readLightColors } from "../tokenColors";
import type { PotatoColors } from "./potatoColors";

/** Potato's light-theme colours as literal hex, for the tab icon and social preview drawn on the server. */
export async function potatoImageColors(): Promise<PotatoColors> {
  const c = await readLightColors([
    "mark-sclera",
    "mark-pupil",
    "mascot-potato-skin",
    "mascot-potato-line",
    "mascot-potato-phone",
    "mascot-potato-screen",
    "mascot-potato-couch",
  ]);
  return {
    sclera: c["mark-sclera"],
    pupil: c["mark-pupil"],
    skin: c["mascot-potato-skin"],
    line: c["mascot-potato-line"],
    phone: c["mascot-potato-phone"],
    screen: c["mascot-potato-screen"],
    couch: c["mascot-potato-couch"],
  };
}
