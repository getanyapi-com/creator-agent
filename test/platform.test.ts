import { describe, expect, it } from "vitest";
import { stripContacts } from "../src/contacts.ts";
import { instagramHandle } from "../src/display/instagram.ts";
import { mediaLink, pageLink } from "../src/display/links.ts";
import { ENDPOINTS, type Endpoint } from "../src/endpoints.ts";
import { isMediaUrl } from "../src/mediaUrl.ts";
import {
  countryNameToIso2,
  creatorKey,
  instagramShortcode,
  isValidInstagramHandle,
  parseCreatorKey,
  profileUrl,
  validHandleFor,
  videoPlatform,
  videoUrl,
} from "../src/platform.ts";
import { readPublishedPrices } from "../src/prices.ts";
import { canonicalCalls } from "../src/tools/canonical.ts";
import { FINISH_TOOL, RESEARCH_TOOLS } from "../src/tools/schemas.ts";
import { cleanText } from "../src/untrusted.ts";
import { toolCall } from "./fakes.ts";
import { IG_AVATAR, IG_COVER, IG_VIDEO } from "./instagramMedia.ts";

describe("creator and video identity across TikTok and Instagram", () => {
  it("keys the same handle apart per platform and reads a bare key as TikTok's", () => {
    expect(creatorKey("instagram", "@NaokiMatcha")).toBe("instagram:naokimatcha");
    expect(creatorKey("tiktok", "naokimatcha")).not.toBe(creatorKey("instagram", "naokimatcha"));
    expect(parseCreatorKey("instagram:ann")).toEqual({ platform: "instagram", handle: "ann" });
    expect(parseCreatorKey("@Ann")).toEqual({ platform: "tiktok", handle: "ann" });
  });

  it("names an Instagram reel reel:<shortcode> and builds both platforms' links", () => {
    expect(videoPlatform("reel:DXHRGxvzdVo")).toBe("instagram");
    expect(videoPlatform("7697388056269131039")).toBe("tiktok");
    expect(instagramShortcode("reel:DXHRGxvzdVo")).toBe("DXHRGxvzdVo");
    expect(instagramShortcode("reel:a/b")).toBeNull();
    expect(videoUrl("instagram", "ann", "reel:DXHRGxvzdVo")).toBe("https://www.instagram.com/reel/DXHRGxvzdVo/");
    expect(videoUrl("tiktok", "ann", "123")).toBe("https://www.tiktok.com/@ann/video/123");
    expect(profileUrl("instagram", "Ann")).toBe("https://www.instagram.com/ann/");
    expect(profileUrl("tiktok", "ann")).toBe("https://www.tiktok.com/@ann");
  });
});

describe("Instagram handles", () => {
  it("accepts any handle Instagram's rules allow, common words and 30 characters included", () => {
    for (const h of ["gram", "my", "a", "x".repeat(30), "ann.creates", "_ann_"]) expect(isValidInstagramHandle(h)).toBe(true);
    for (const h of ["ann..creates", ".ann", "ann.", "x".repeat(31), "Ann", "@ann", ""]) expect(isValidInstagramHandle(h)).toBe(false);
    expect(validHandleFor("instagram", "@Gram")).toBe("gram");
    expect(validHandleFor("tiktok", "x".repeat(25))).toBeNull();
  });

  it("still reads a common word after a network's name in a bio as no handle", () => {
    expect(instagramHandle("gram")).toBeNull();
    expect(instagramHandle("@Ann.Creates")).toBe("ann.creates");
  });
});

describe("countryNameToIso2", () => {
  it("reads two-letter codes and the English names instagram.account_about gives", () => {
    const cases: [string, string][] = [
      ["United States", "US"],
      ["United Kingdom", "GB"],
      ["South Korea", "KR"],
      ["Taiwan", "TW"],
      ["Hong Kong", "HK"],
      ["Türkiye", "TR"],
      ["Turkey", "TR"],
      ["Czech Republic", "CZ"],
      ["Czechia", "CZ"],
      ["Russia", "RU"],
      ["Vietnam", "VN"],
      ["Macau", "MO"],
      ["Germany", "DE"],
      ["US", "US"],
      ["us", "US"],
    ];
    for (const [name, code] of cases) expect(countryNameToIso2(name)).toBe(code);
  });

  it("returns null for an unknown name, an empty one, or a retired code", () => {
    for (const v of ["", "  ", "Atlantis", "UK", "SU", "QQ"]) expect(countryNameToIso2(v)).toBeNull();
  });
});

describe("Instagram reel ids and links in tool calls", () => {
  const args = (name: string, a: Record<string, unknown>) => JSON.parse(canonicalCalls([toolCall("c1", name, a)], RESEARCH_TOOLS).calls[0]?.function.arguments ?? "{}") as Record<string, unknown>;

  it("keeps a reel id, its transcript and watch ids, and a reel link as the model wrote them", () => {
    for (const video of ["reel:DXHRGxvzdVo", "reel:DX-1234567", "https://www.instagram.com/reel/DXHRGxvzdVo/", "https://www.instagram.com/p/DXHRGxvzdVo", "7697388056269131039"]) {
      expect(args("inspect_video", { video }).video).toBe(video);
    }
    const finish = {
      answer: "x",
      creators: [{ handle: "ann", proof_video_id: "reel:DX-1234567", criteria: [{ criterion: "c", state: "met", evidence_id: "t:reel:DXHRGxvzdVo" }] }],
      videos: [{ video_id: "reel:DXHRGxvzdVo" }],
      patterns: [{ pattern: "p", video_ids: ["reel:DX-1234567", "7697388056269131039"] }],
    };
    const out = JSON.parse(canonicalCalls([toolCall("f", "finish", finish)], [FINISH_TOOL]).calls[0]?.function.arguments ?? "{}") as typeof finish;
    expect(out.creators[0]?.proof_video_id).toBe("reel:DX-1234567");
    expect(out.creators[0]?.criteria[0]?.evidence_id).toBe("t:reel:DXHRGxvzdVo");
    expect(out.videos[0]?.video_id).toBe("reel:DXHRGxvzdVo");
    expect(out.patterns[0]?.video_ids).toEqual(["reel:DX-1234567", "7697388056269131039"]);
  });

  it("still removes a contact from a query, and an Instagram link anywhere but a video argument", () => {
    expect(args("search_videos", { query: "matcha ann@example.com https://www.instagram.com/reel/DXHRGxvzdVo/" }).query).toBe("matcha [removed] [removed]");
    expect(args("inspect_video", { video: "https://www.instagram.com/ann.creates/ ann@example.com" }).video).toBe("[removed] [removed]");
  });

  it("removes an Instagram link from scraped text, and from user text unless asked to keep reel links", () => {
    const sinked: string[] = [];
    const caption = cleanText("new reel https://www.instagram.com/reel/DXHRGxvzdVo/ and instagram.com/ann", Infinity, (f) => sinked.push(...f.map((c) => c.value)));
    expect(caption).toBe("new reel [removed] and [removed]");
    expect(sinked).toHaveLength(2);
    const text = "is https://www.instagram.com/reel/DXHRGxvzdVo/ by instagram.com/ann";
    expect(stripContacts(text, "user").clean).toBe("is [removed] by [removed]");
    expect(stripContacts(text, "user", undefined, { keepReelLinks: true }).clean).toBe("is https://www.instagram.com/reel/DXHRGxvzdVo/ by [removed]");
  });
});

describe("Instagram links in the display object", () => {
  it("keeps the cover, profile picture and reel file links live responses gave", () => {
    for (const url of [IG_AVATAR, IG_COVER, IG_VIDEO]) {
      expect(isMediaUrl(url)).toBe(true);
      expect(mediaLink(url)).toBe(url);
    }
    expect(isMediaUrl("https://scontent.xx.fbcdn.net/v/t39.30808-1/a.jpg")).toBe(true);
  });

  it("drops one with an @, a fragment, an unknown query field or another host", () => {
    for (const url of [`${IG_COVER}&x=ann%40example.com`, `${IG_COVER}#frag`, `${IG_COVER}&utm_source=x`, IG_COVER.replace("cdninstagram.com", "cdninstagram.com.evil.io")]) {
      expect(mediaLink(url)).toBeNull();
    }
  });

  it("keeps the profile and reel page links the code builds and drops other Instagram links", () => {
    for (const url of ["https://www.instagram.com/ann.creates/", "https://www.instagram.com/reel/DXHRGxvzdVo/", "https://www.instagram.com/gram/"]) expect(pageLink(url)).toBe(url);
    for (const url of ["https://www.instagram.com/ann..x/", "https://www.instagram.com/reel/a/", "https://www.instagram.com/ann", "https://instagram.com/ann/", "https://www.instagram.com/ann/?igsh=1", "https://www.instagram.com/reel/DXHRGxvzdVo/x/"]) {
      expect(pageLink(url)).toBeNull();
    }
  });
});

describe("reading published prices when the catalog cannot be read", () => {
  const catalog = (broken: Endpoint, how: "throw" | "json") => async (input: string | URL | Request) => {
    const endpoint = String(input).split("/v1/apis/")[1] as Endpoint;
    if (endpoint === broken && how === "throw") throw new Error("socket hang up");
    if (endpoint === broken) return new Response("<html>not json</html>");
    return new Response(JSON.stringify({ lanes: [{ source: { id: ENDPOINTS[endpoint].source }, pricing: { maxUsd: ENDPOINTS[endpoint].priceUsd } }] }));
  };

  it("prices an optional endpoint null when its request throws or its answer is not JSON", async () => {
    for (const how of ["throw", "json"] as const) {
      const prices = await readPublishedPrices("k", catalog("instagram.reels_search", how));
      expect(prices["instagram.reels_search"]).toBeNull();
      expect(prices["instagram.profile"]).toBe(ENDPOINTS["instagram.profile"].priceUsd);
    }
  });

  it("still throws, naming it, for an endpoint every run needs", async () => {
    await expect(readPublishedPrices("k", catalog("tiktok.profile", "throw"))).rejects.toThrow(/tiktok\.profile: catalog could not be read/);
    await expect(readPublishedPrices("k", catalog("tiktok.profile", "json"))).rejects.toThrow(/tiktok\.profile/);
  });
});
