import { DEV_TOOLS } from "@/dev/devTools";
import { DEFAULT_LOGO, logoById, type Logo } from "./logos";
import { MARK_VIEWBOX } from "./mark";
import type { Paint } from "./mascot";
import { svgMarkup } from "./svgMarkup";
import { readLightColors } from "./tokenColors";

/** The page's own tokens a drawn image sets around the mascot: its tile, and the social preview's page and text. */
const FRAME_TOKENS = ["mark-tile", "bg", "fg", "fg-muted", "accent-soft"] as const;

/** The light theme's colours for `logo` and its frame, as literal hex: the paint for an image drawn on the server. */
export async function imagePaint(logo: Logo): Promise<Paint> {
  const hex: Record<string, string> = await readLightColors([...new Set([...logo.tokens, ...FRAME_TOKENS])]);
  return (token) => {
    const value = hex[token];
    if (value === undefined) throw new Error(`--${token} was not read for the ${logo.name} image`);
    return value;
  };
}

/** The logo an image request asks for with `?logo=B`, which only a dev build honours, as it does on the page. */
export function requestedLogo(request: Request): Logo {
  return DEV_TOOLS ? logoById(new URL(request.url).searchParams.get("logo")) : DEFAULT_LOGO;
}

/** The whole mascot as an SVG document `width` by `height` pixels, the drawing centred in it at its own proportions. */
export function figureSvg(logo: Logo, paint: Paint, width: number, height: number): string {
  return svgMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" width={width} height={height} viewBox={logo.figureViewBox}>
      {logo.figure(paint)}
    </svg>,
  );
}

/**
 * The mascot's face on the app's blue tile, as an SVG document `size` pixels square: the browser tab and the home
 * screen icon. The tile's corner and the face's inset are drawn on the face's 32-unit square. `rounded` false fills
 * the square to its corners, for a home screen, which rounds an icon itself and shows a transparent corner as black.
 */
export function tileSvg(logo: Logo, paint: Paint, size: number, rounded: boolean): string {
  // On the tile the mark's outline takes the white of the eye: a dark edge on blue is mud at 16 pixels.
  const onTile: Paint = (token) => paint(token === "mark-line" ? "mark-sclera" : token);
  return svgMarkup(
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox={MARK_VIEWBOX}>
      <rect width={32} height={32} rx={rounded ? 7 : 0} fill={paint("mark-tile")} />
      <g transform="translate(16 16) scale(0.86) translate(-16 -16)">{logo.face(onTile)}</g>
    </svg>,
  );
}

/** An SVG document as a data URL, which the PNG renderer takes as an image. */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}
