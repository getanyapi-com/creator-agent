import { ImageResponse } from "next/og";
import { imagePaint, requestedLogo, svgDataUrl, tileSvg } from "@/brand/markImage";

/** 180 pixels square: the size iOS asks for a home screen icon at, and lurk's apple-icon.png. */
const SIZE = 180;

/** The home screen icon: the mascot's face on its tile, as a PNG, which is the only format iOS takes. */
export async function GET(request: Request) {
  const logo = requestedLogo(request);
  const svg = tileSvg(logo, await imagePaint(logo), SIZE, false);
  // eslint-disable-next-line @next/next/no-img-element -- the PNG renderer draws plain img elements
  return new ImageResponse(<img src={svgDataUrl(svg)} width={SIZE} height={SIZE} alt="" />, { width: SIZE, height: SIZE });
}
