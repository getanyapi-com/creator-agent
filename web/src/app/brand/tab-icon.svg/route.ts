import { imageColors, requestedLogo, tileSvg } from "@/brand/markImage";

/** The browser tab icon: the logo on its tile. Drawn as a vector, so one file serves every size a browser asks for. */
export async function GET(request: Request) {
  const svg = tileSvg(requestedLogo(request), await imageColors(), 32, true);
  return new Response(svg, { headers: { "content-type": "image/svg+xml" } });
}
