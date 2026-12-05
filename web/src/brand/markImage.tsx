import { DEV_TOOLS } from "@/dev/devTools";
import { DEFAULT_LOGO, logoById, type Logo } from "./logos";
import { MARK_VIEWBOX, type MarkColors } from "./mark";
import { svgMarkup } from "./svgMarkup";
import { readLightColors } from "./tokenColors";

/** The colours a drawn image uses: the mark's own tokens and the tile it sits on, from the light theme. */
export interface ImageColors extends MarkColors {
  tile: string;
  bg: string;
  fg: string;
  fgMuted: string;
  accentSoft: string;
}

export async function imageColors(): Promise<ImageColors> {
  const c = await readLightColors(["mark-sclera", "mark-pupil", "mark-line", "mark-iris", "mascot-eyes-screen", "mark-tile", "bg", "fg", "fg-muted", "accent-soft", "mascot-raccoon-fur", "mascot-raccoon-mask", "mascot-raccoon-pale", "mascot-cat-fur", "mascot-cat-screen", "mascot-camera-body", "mascot-camera-lens"]);
  return {
    sclera: c["mark-sclera"],
    pupil: c["mark-pupil"],
    line: c["mark-line"],
    iris: c["mark-iris"],
    eyesScreen: c["mascot-eyes-screen"],
    mascotRaccoonFur: c["mascot-raccoon-fur"],
    mascotRaccoonMask: c["mascot-raccoon-mask"],
    mascotRaccoonPale: c["mascot-raccoon-pale"],
    catFur: c["mascot-cat-fur"],
    catScreen: c["mascot-cat-screen"],
    cameraBody: c["mascot-camera-body"],
    cameraLens: c["mascot-camera-lens"],
    tile: c["mark-tile"],
    bg: c.bg,
    fg: c.fg,
    fgMuted: c["fg-muted"],
    accentSoft: c["accent-soft"],
  };
}

/** The logo an image request asks for with `?logo=B`, which only a dev build honours, as it does on the page. */
export function requestedLogo(request: Request): Logo {
  return DEV_TOOLS ? logoById(new URL(request.url).searchParams.get("logo")) : DEFAULT_LOGO;
}

/** The mark on its own, as an SVG document `size` pixels square. */
export function markSvg(logo: Logo, colors: MarkColors, size: number): string {
  const { Mark } = logo;
  return svgMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox={MARK_VIEWBOX}>
      <Mark colors={colors} />
    </svg>,
  );
}

/**
 * The mark on the app's blue tile, as an SVG document `size` pixels square: the browser tab and the home screen
 * icon. The tile's corner and the mark's inset are drawn on the mark's 32-unit square. `rounded` false fills the
 * square to its corners, for a home screen, which rounds an icon itself and shows a transparent corner as black.
 */
export function tileSvg(logo: Logo, colors: ImageColors, size: number, rounded: boolean): string {
  const { Mark } = logo;
  return svgMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox={MARK_VIEWBOX}>
      <rect width={32} height={32} rx={rounded ? 7 : 0} fill={colors.tile} />
      {/* On the tile the outline takes the white of the eye: a dark edge on blue is mud at 16 pixels. */}
      <g transform="translate(16 16) scale(0.86) translate(-16 -16)">
        <Mark colors={{ ...colors, line: colors.sclera }} />
      </g>
    </svg>,
  );
}

/** An SVG document as a data URL, which the PNG renderer takes as an image. */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
