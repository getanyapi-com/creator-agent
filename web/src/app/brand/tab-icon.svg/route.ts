import { imagePaint, tileSvg } from "@/brand/markImage";

/** The browser tab icon: the mascot's face on its tile. Drawn as a vector, so one file serves every size a browser asks for. */
export async function GET() {
  const svg = tileSvg(await imagePaint(), 32, true);
  return new Response(svg, { headers: { "content-type": "image/svg+xml" } });
}
