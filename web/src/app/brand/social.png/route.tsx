import { ImageResponse } from "next/og";
import { figureSvg, imagePaint, requestedLogo, svgDataUrl, tileSvg } from "@/brand/markImage";
import { SOCIAL_SIZE } from "@/brand/social";
import { readSocialFonts } from "@/brand/socialFonts";
import { DESCRIPTION, PRODUCT_NAME, PROMISE, PROVIDER_CREDIT } from "@/lib/brand";

/** Every length below is drawn at twice a 1200 by 630 card, so it stays sharp where a card is shown large. */
const U = SOCIAL_SIZE.width / 1200;

/** The link preview: name, promise and the whole mascot watching its reel, in the light theme. */
export async function GET(request: Request) {
  const logo = requestedLogo(request);
  const paint = await imagePaint(logo);
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: paint("bg"), color: paint("fg"), fontFamily: "Instrument Sans" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: 700 * U, padding: `${72 * U}px 0 ${72 * U}px ${80 * U}px` }}>
          <div style={{ display: "flex", alignItems: "center", fontSize: 34 * U, fontWeight: 500 }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- the PNG renderer draws plain img elements */}
            <img src={svgDataUrl(tileSvg(logo, paint, 52 * U, true))} width={52 * U} height={52 * U} alt="" />
            <span style={{ marginLeft: 14 * U }}>{PRODUCT_NAME}</span>
            <span style={{ marginLeft: 10 * U, color: paint("fg-muted") }}>{PROVIDER_CREDIT}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ fontSize: 60 * U, fontWeight: 600, lineHeight: 1.05, letterSpacing: "-0.02em" }}>{PROMISE}</div>
            <div style={{ marginTop: 24 * U, fontSize: 26 * U, lineHeight: 1.4, color: paint("fg-muted") }}>{DESCRIPTION}</div>
          </div>
        </div>
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center", margin: 40 * U, borderRadius: 32 * U, background: paint("accent-soft") }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the PNG renderer draws plain img elements */}
          <img src={svgDataUrl(figureSvg(logo, paint, 400 * U, 400 * U))} width={400 * U} height={400 * U} alt="" />
        </div>
      </div>
    ),
    { ...SOCIAL_SIZE, fonts: await readSocialFonts() },
  );
}
