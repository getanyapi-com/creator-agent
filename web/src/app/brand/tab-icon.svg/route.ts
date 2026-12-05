import { imagePaint, requestedLogo, tileSvg } from "@/brand/markImage";

/** The browser tab icon: the mascot's face on its tile. Drawn as a vector, so one file serves every size a browser asks for. */
export async function GET(request: Request) {
  const logo = requestedLogo(request);
  const svg = tileSvg(logo, await imagePaint(logo), 32, true);
  return new Response(svg, { headers: { "content-type": "image/svg+xml" } });
}
